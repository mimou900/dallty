import { useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { endOfDay, isSameDay } from "date-fns";
import { Check, Hourglass } from "@/components/icons";

import { useAddBooking } from "@/features/desk/components/add-booking";
import { BookingSheet, useBookingChanges } from "@/features/desk/components/booking-sheet";
import { useBookingItem, type BookingItem } from "@/features/desk/use-booking-item";
import { Avatar } from "@/components/shared/tiles";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { useManagedBusinesses } from "@/features/desk/queries/businesses";
import {
  useManagedStaff,
  useMyStaffRecord,
  useStaffSchedules,
} from "@/features/desk/queries/staff";
import { useBookingContacts, useManagedBookings } from "@/features/desk/queries/bookings";
import { dayKey, useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

const HOUR = 76; // pixels
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const clock = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));

/** One day, hour by hour, one column per person. Tap an appointment to open it, tap an
 *  empty time to add one; with a mouse, drag an appointment to move it. */
export function DayGrid({ day }: { day: Date }) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const add = useAddBooking();
  const { isStaffOnly, staffId: myId } = useMyStaffRecord();
  const businesses = useManagedBusinesses();
  const ids = useMemo(() => (businesses.data ?? []).map((b) => b.id), [businesses.data]);
  const range = useMemo(
    () => ({ from: day.toISOString(), to: endOfDay(day).toISOString() }),
    [day],
  );
  const bookings = useManagedBookings(ids, range.from, range.to);
  const contacts = useBookingContacts(ids, range.from, range.to).data;
  const team = useManagedStaff(ids);
  const toItem = useBookingItem(ids);

  const items = (bookings.data ?? [])
    .filter((b) => ["pending", "confirmed", "completed"].includes(b.status))
    .map((b) => toItem(b, contacts));
  // Someone who left can still have appointments: their column stays while it has any.
  const people = (team.data ?? []).filter((s) =>
    isStaffOnly ? s.id === myId : s.is_active || items.some((x) => x.staffId === s.id),
  );

  const [openId, setOpenId] = useState<string | null>(null);
  const [drop, setDrop] = useState<{ item: BookingItem; start: Date; staffId: string } | null>(
    null,
  );
  const { busy, move } = useBookingChanges(() => setDrop(null));
  const dragged = useRef<{ item: BookingItem; offset: number } | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const isToday = isSameDay(day, now);

  const hoursOf = useDayHours(
    people.map((p) => p.id),
    day,
  );
  const shifts = people.map((p) => hoursOf(p.id));
  const known = shifts.flatMap((s) => s ?? []);
  const starts = items.map((x) => minutesOf(new Date(x.startsAt)));
  const ends = items.map((x) =>
    isSameDay(new Date(x.endsAt), day) ? minutesOf(new Date(x.endsAt)) : 24 * 60,
  );
  const first = Math.floor(Math.min(9 * 60, ...known.map((s) => s[0]), ...starts) / 60);
  const last = Math.ceil(Math.max(19 * 60, ...known.map((s) => s[1]), ...ends) / 60);
  const y = (minutes: number) => ((minutes - first * 60) / 60) * HOUR + 12;
  const height = (last - first) * HOUR + 24;
  const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i);

  // Opens on the present, or on the first client of another day.
  const loaded = bookings.isSuccess && team.isSuccess;
  const aim = isToday ? minutesOf(now) - 60 : Math.min(...starts, 9 * 60);
  useEffect(() => {
    if (loaded) scroller.current?.scrollTo({ top: Math.max(0, y(aim) - 12) });
    // Only when another day opens, never while someone is reading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, +day]);

  function timeAt(e: { clientY: number; currentTarget: HTMLElement }, offset = 0, step = 15) {
    const top = e.currentTarget.getBoundingClientRect().top + 12;
    const minutes = first * 60 + ((e.clientY - offset - top) / HOUR) * 60;
    const at = new Date(day);
    // A tap means the box it lands in; a dragged card, the nearest line.
    const round = offset ? Math.round : Math.floor;
    at.setHours(0, Math.min(24 * 60 - step, Math.max(0, round(minutes / step) * step)), 0, 0);
    return at;
  }

  if (businesses.isError || bookings.isError || team.isError)
    return <p className="py-8 text-center text-lg">{t("load_error")}</p>;
  if (!loaded) return <div className="h-96 animate-pulse rounded-3xl bg-muted" />;
  if (!people.length) return <p className="py-8 text-center text-lg">{t("no_team")}</p>;

  return (
    <>
      <div
        ref={scroller}
        className="relative h-[calc(100dvh-19rem)] min-h-80 overflow-auto overscroll-contain rounded-3xl border bg-card lg:h-[calc(100dvh-16rem)]"
      >
        <div className="min-w-fit">
          {people.length > 1 && (
            <div className="sticky top-0 z-20 flex border-b bg-card">
              <div className="sticky start-0 z-10 w-14 shrink-0 bg-card" />
              {people.map((p) => (
                <div
                  key={p.id}
                  className="flex w-0 min-w-36 flex-1 items-center justify-center gap-2 border-s px-2 py-2 font-semibold"
                >
                  <Avatar name={p.full_name} photo={p.avatar_url} className="size-9 text-base" />
                  <span className="truncate">{p.full_name.split(" ")[0]}</span>
                </div>
              ))}
            </div>
          )}
          <div className="flex" style={{ height }}>
            <div className="sticky start-0 z-10 w-14 shrink-0 bg-card">
              {hours.map((h) => (
                <span
                  key={h}
                  className="absolute end-2 -translate-y-1/2 text-sm tabular-nums text-muted-foreground"
                  style={{ top: y(h * 60) }}
                >
                  {String(h).padStart(2, "0")}:00
                </span>
              ))}
            </div>
            {people.map((p, i) => (
              // A shortcut for touch and mouse: the Add button does the same from the keyboard.
              <div
                key={p.id}
                data-column={p.id}
                className="relative w-0 min-w-36 flex-1 cursor-pointer border-s"
                onClick={(e) => add({ start: timeAt(e, 0, 30), staffId: p.id })}
                onDragOver={(e) => dragged.current && e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const held = dragged.current;
                  dragged.current = null;
                  if (!held) return;
                  const start = timeAt(e, held.offset || 1);
                  if (+start !== +new Date(held.item.startsAt) || p.id !== held.item.staffId)
                    setDrop({ item: held.item, start, staffId: p.id });
                }}
              >
                {closedParts(shifts[i], first * 60, last * 60).map(([a, b]) => (
                  <div
                    key={a}
                    aria-hidden
                    className="absolute inset-x-0 bg-secondary"
                    style={{ top: y(a), height: y(b) - y(a) }}
                  />
                ))}
                {hours.map((h) => (
                  <div
                    key={h}
                    aria-hidden
                    className="absolute inset-x-0 border-t"
                    style={{ top: y(h * 60) }}
                  />
                ))}
                {isToday && minutesOf(now) >= first * 60 && minutesOf(now) <= last * 60 && (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-[#e0162b]"
                    style={{ top: y(minutesOf(now)) }}
                  />
                )}
                {items
                  .filter((x) => x.staffId === p.id)
                  .map((x) => {
                    const start = new Date(x.startsAt);
                    const length = (+new Date(x.endsAt) - +start) / 60_000;
                    const tall = Math.max(36, (length / 60) * HOUR - 2);
                    return (
                      <button
                        key={x.id}
                        type="button"
                        draggable={x.status !== "completed"}
                        onDragStart={(e) => {
                          const { top } = e.currentTarget.getBoundingClientRect();
                          dragged.current = { item: x, offset: e.clientY - top };
                        }}
                        onDragEnd={() => (dragged.current = null)}
                        onClick={(e) => {
                          e.stopPropagation();
                          setOpenId(x.id);
                        }}
                        className={cn(
                          "absolute inset-x-1 flex flex-col overflow-hidden rounded-xl px-2 py-1 text-start leading-tight",
                          x.status === "pending"
                            ? "border-2 border-dashed border-wait-strong bg-wait text-wait-foreground"
                            : x.status === "completed"
                              ? "border-s-4 border-muted-foreground/40 bg-secondary text-muted-foreground"
                              : "border-s-4 border-primary bg-primary-surface",
                        )}
                        style={{ top: y(minutesOf(start)) + 1, height: tall }}
                      >
                        <span className="flex w-full items-center gap-1 font-semibold">
                          {x.status === "pending" && (
                            <Hourglass aria-hidden className="size-4 shrink-0" />
                          )}
                          {x.status === "completed" && (
                            <Check aria-hidden className="size-4 shrink-0" weight="bold" />
                          )}
                          <span dir="auto" className="truncate">
                            {x.client}
                          </span>
                        </span>
                        {tall >= 44 && (
                          <span className="w-full truncate text-sm">
                            <bdi className="tabular-nums">{show.time(start)}</bdi> {x.service}
                          </span>
                        )}
                      </button>
                    );
                  })}
              </div>
            ))}
          </div>
        </div>
      </div>

      <BookingSheet
        item={items.find((x) => x.id === openId) ?? null}
        onClose={() => setOpenId(null)}
      />
      <AlertDialog open={Boolean(drop)} onOpenChange={(open) => !open && setDrop(null)}>
        {drop && (
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("move_q")}</AlertDialogTitle>
              <AlertDialogDescription className="text-lg text-foreground">
                <b>{drop.item.client}</b>
                <br />
                <bdi dir="ltr">
                  {show.time(drop.item.startsAt)} → <b>{show.time(drop.start)}</b>
                </bdi>
                {drop.staffId !== drop.item.staffId &&
                  ` · ${people.find((p) => p.id === drop.staffId)?.full_name}`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("back")}</AlertDialogCancel>
              <AlertDialogAction
                disabled={busy}
                onClick={() => move(drop.item, drop.start, drop.staffId)}
              >
                {t("yes_move")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        )}
      </AlertDialog>
    </>
  );
}

function closedParts(shifts: [number, number][] | null, first: number, last: number) {
  if (!shifts) return [];
  const out: [number, number][] = [];
  let cursor = first;
  for (const [a, b] of shifts) {
    if (a > cursor) out.push([cursor, a]);
    cursor = Math.max(cursor, b);
  }
  if (cursor < last) out.push([cursor, last]);
  return out;
}

/** When each person works that day: days off first, then special hours, then the week. */
function useDayHours(staffIds: string[], day: Date) {
  const key = dayKey(day);
  const weekly = useStaffSchedules(staffIds);
  const special = useQuery({
    queryKey: ["admin-staff-day-rules", "grid", staffIds, key],
    enabled: staffIds.length > 0,
    queryFn: async () => {
      const [off, hours] = await Promise.all([
        supabase
          .from("staff_time_off")
          .select("staff_id, starts_at")
          .in("staff_id", staffIds)
          .eq("day", key),
        supabase
          .from("staff_branch_day_hours")
          .select("staff_id, starts_at, ends_at")
          .in("staff_id", staffIds)
          .eq("day", key),
      ]);
      if (off.error) throw off.error;
      if (hours.error) throw hours.error;
      return { off: off.data, hours: hours.data };
    },
  });
  return (staffId: string): [number, number][] | null => {
    if (!weekly.data || !special.data) return null;
    if (special.data.off.some((r) => r.staff_id === staffId && !r.starts_at)) return [];
    const own = special.data.hours.filter((r) => r.staff_id === staffId);
    const rows = own.length
      ? own
      : weekly.data.filter((r) => r.staff_id === staffId && r.weekday === day.getDay());
    return rows
      .map((r): [number, number] => [clock(r.starts_at), clock(r.ends_at)])
      .sort((a, b) => a[0] - b[0]);
  };
}
