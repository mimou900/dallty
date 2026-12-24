import { useEffect, useRef, useState, type DragEvent } from "react";
import { isSameDay } from "date-fns";
import { Check, Hourglass } from "@/components/icons";

import { useAddBooking } from "@/features/desk/components/add-booking";
import { BookingSheet, useBookingChanges } from "@/features/desk/components/booking-sheet";
import type { BookingItem } from "@/features/desk/use-booking-item";
import { useWorkingHours, type CalendarPerson } from "@/features/desk/use-calendar";
import { closedParts, sideBySide, type Span } from "@/features/desk/calendar-layout";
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
import { dayKey, useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

const HOUR = 84; // pixels
const EDGE = 12; // room above the first hour, for its label
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();

/** One column: a person's day, or a day of everyone shown. */
type Column = { key: string; day: Date; person: CalendarPerson | null };

/**
 * The hours down the side and the appointments as blocks, one colour per person. A single day has
 * a column per person; several days have a column per day. Tap a block to open it, tap an empty
 * time to add one; with a mouse, drag a block to move it.
 */
export function CalendarGrid({
  days,
  people,
  items,
  onDay,
  onPerson,
}: {
  days: Date[];
  /** Whose appointments these are. */
  people: CalendarPerson[];
  items: BookingItem[];
  /** The name of a day was tapped. */
  onDay: (day: Date) => void;
  /** Someone's face was tapped. */
  onPerson: (id: string) => void;
}) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const add = useAddBooking();
  const byPerson = days.length === 1;
  const columns: Column[] = byPerson
    ? people.map((person) => ({ key: person.id, day: days[0], person }))
    : days.map((day) => ({
        key: dayKey(day),
        day,
        person: people.length === 1 ? people[0] : null,
      }));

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
  const hasToday = days.some((d) => isSameDay(d, now));

  const hoursOf = useWorkingHours(
    people.map((p) => p.id),
    days,
  );
  /** Open while anyone in this column works. */
  const shiftsOf = ({ day, person }: Column): Span[] | null => {
    const all = (person ? [person] : people).map((p) => hoursOf(p.id, day));
    return all.some((s) => s === null) ? null : all.flatMap((s) => s ?? []);
  };
  const shifts = columns.map(shiftsOf);

  const spanOf = (x: BookingItem): Span => {
    const start = new Date(x.startsAt);
    const from = minutesOf(start);
    // Past midnight it goes on to the bottom of its own day.
    return { from, to: Math.min(24 * 60, from + (+new Date(x.endsAt) - +start) / 60_000) };
  };
  const spans = items.map(spanOf);
  const known = shifts.flatMap((s) => s ?? []);
  const first = Math.floor(
    Math.min(9 * 60, ...known.map((s) => s.from), ...spans.map((s) => s.from)) / 60,
  );
  const last = Math.ceil(
    Math.max(19 * 60, ...known.map((s) => s.to), ...spans.map((s) => s.to)) / 60,
  );
  const y = (minutes: number) => ((minutes - first * 60) / 60) * HOUR + EDGE;
  const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i);
  const nowAt = minutesOf(now);
  const showsNow = hasToday && nowAt >= first * 60 && nowAt <= last * 60;

  // Opens on the present, or on the first client of other days, with today's column in sight.
  const aim = hasToday ? nowAt - 60 : Math.min(...spans.map((s) => s.from), 9 * 60);
  const opened = `${dayKey(days[0])}/${days.length}`;
  useEffect(() => {
    const box = scroller.current;
    if (!box) return;
    box.scrollTo({ top: Math.max(0, y(aim) - EDGE) });
    if (!byPerson)
      box.querySelector("[data-today]")?.scrollIntoView({ inline: "center", block: "nearest" });
    // Only when other days open, never while someone is reading.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [opened]);

  function timeAt(
    e: { clientY: number; currentTarget: HTMLElement },
    day: Date,
    offset = 0,
    step = 15,
  ) {
    const top = e.currentTarget.getBoundingClientRect().top + EDGE;
    const minutes = first * 60 + ((e.clientY - offset - top) / HOUR) * 60;
    const at = new Date(day);
    // A tap means the box it lands in; a dragged block, the nearest line.
    const round = offset ? Math.round : Math.floor;
    at.setHours(0, Math.min(24 * 60 - step, Math.max(0, round(minutes / step) * step)), 0, 0);
    return at;
  }

  function dropOn(e: DragEvent<HTMLElement>, { day, person }: Column) {
    e.preventDefault();
    const held = dragged.current;
    dragged.current = null;
    if (!held) return;
    // An appointment stays in its own salon.
    if (person && person.businessId !== held.item.businessId) return;
    const start = timeAt(e, day, held.offset || 1);
    const staffId = person?.id ?? held.item.staffId;
    if (+start !== +new Date(held.item.startsAt) || staffId !== held.item.staffId)
      setDrop({ item: held.item, start, staffId });
  }

  const hourLabel = (h: number) => `${String(h).padStart(2, "0")}:00`;

  return (
    <>
      <div
        ref={scroller}
        className={cn(
          // On a phone it ends where the tab bar starts.
          "relative -mx-4 -mb-14 min-h-80 overflow-auto overscroll-contain border-y bg-card sm:mx-0 sm:rounded-3xl sm:border lg:mb-0",
          // Several days have the row of names above them.
          byPerson
            ? "h-[calc(100dvh-17rem)] lg:h-[calc(100dvh-13.5rem)]"
            : "h-[calc(100dvh-20.5rem)] lg:h-[calc(100dvh-17rem)]",
        )}
      >
        <div className="min-w-fit">
          <div className="sticky top-0 z-20 flex border-b bg-card">
            <div className="sticky start-0 z-10 w-13 shrink-0 bg-card" />
            {columns.map((c) => {
              const today = isSameDay(c.day, now);
              return (
                <button
                  key={c.key}
                  type="button"
                  data-today={(!byPerson && today) || undefined}
                  onClick={() => (byPerson ? onPerson(c.person!.id) : onDay(c.day))}
                  className="flex w-0 min-w-26 flex-1 flex-col items-center gap-1 px-1 py-2 hover:bg-secondary"
                >
                  {byPerson ? (
                    <>
                      <span className="rounded-full p-0.5" style={{ background: c.person!.color }}>
                        <Avatar
                          name={c.person!.name}
                          photo={c.person!.photo}
                          className="size-10 border-2 border-card bg-card text-base"
                        />
                      </span>
                      <span className="w-full truncate text-sm font-semibold">
                        {c.person!.name}
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="text-sm text-muted-foreground">
                        {show.weekday(c.day, "short")}
                      </span>
                      <span
                        className={cn(
                          "grid size-9 place-items-center rounded-full text-lg font-semibold",
                          today && "bg-primary text-primary-foreground",
                        )}
                      >
                        {c.day.getDate()}
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
          <div className="flex" style={{ height: (last - first) * HOUR + EDGE * 2 }}>
            <div className="sticky start-0 z-10 w-13 shrink-0 bg-card">
              {hours.map((h) => (
                <span
                  key={h}
                  className={cn(
                    "absolute inset-x-0 -translate-y-1/2 text-center text-xs tabular-nums text-muted-foreground",
                    // The time it is now is written there instead.
                    showsNow && Math.abs(h * 60 - nowAt) < 12 && "invisible",
                  )}
                  style={{ top: y(h * 60) }}
                >
                  {hourLabel(h)}
                </span>
              ))}
              {showsNow && (
                <span
                  className="absolute inset-x-1 -translate-y-1/2 rounded-full bg-[#e0162b] py-0.5 text-center text-xs font-bold tabular-nums text-white"
                  style={{ top: y(nowAt) }}
                >
                  {show.time(now)}
                </span>
              )}
            </div>
            {columns.map((c, i) => {
              const mine = items.filter(
                (x) =>
                  isSameDay(new Date(x.startsAt), c.day) &&
                  (c.person ? x.staffId === c.person.id : true),
              );
              const mySpans = mine.map(spanOf);
              const places = sideBySide(mySpans);
              return (
                // A shortcut for touch and mouse: the Add button does the same from the keyboard.
                <div
                  key={c.key}
                  data-column={c.key}
                  className="relative w-0 min-w-26 flex-1 cursor-pointer border-s"
                  onClick={(e) =>
                    add({
                      start: timeAt(e, c.day, 0, 30),
                      staffId: c.person?.id,
                      businessId: c.person?.businessId,
                    })
                  }
                  onDragOver={(e) => dragged.current && e.preventDefault()}
                  onDrop={(e) => dropOn(e, c)}
                >
                  {closedParts(shifts[i], first * 60, last * 60).map((part) => (
                    <div
                      key={part.from}
                      aria-hidden
                      className="absolute inset-x-0 bg-[repeating-linear-gradient(135deg,var(--color-secondary)_0_6px,transparent_6px_9px)]"
                      style={{ top: y(part.from), height: y(part.to) - y(part.from) }}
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
                  {showsNow && isSameDay(c.day, now) && (
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 z-10 h-0.5 bg-[#e0162b]"
                      style={{ top: y(nowAt) }}
                    />
                  )}
                  {mine.map((x, at) => {
                    const { from, to } = mySpans[at];
                    const { lane, lanes } = places[at];
                    const tall = Math.max(20, ((to - from) / 60) * HOUR - 2);
                    const who = people.find((p) => p.id === x.staffId);
                    const Mark =
                      x.status === "pending" ? Hourglass : x.status === "completed" ? Check : null;
                    const time = (
                      <bdi dir="ltr" className="font-normal tabular-nums">
                        {show.time(x.startsAt)}
                        {tall >= 38 && ` – ${show.time(x.endsAt)}`}
                      </bdi>
                    );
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
                          "absolute overflow-hidden rounded-lg border px-1.5 text-start text-sm leading-tight text-[#101828]",
                          tall >= 38 ? "flex flex-col items-stretch py-0.5" : "flex items-center",
                          x.status === "pending"
                            ? "border-2 border-dashed border-[#101828]/55"
                            : "border-[#101828]/10",
                          x.status === "completed" && "opacity-55",
                        )}
                        style={{
                          top: y(from) + 1,
                          height: tall,
                          insetInlineStart: `calc(${(lane / lanes) * 100}% + 2px)`,
                          width: `calc(${100 / lanes}% - 4px)`,
                          background: who?.color,
                        }}
                      >
                        {tall >= 38 ? (
                          <>
                            <span className="flex items-center gap-1 text-xs">
                              {Mark && (
                                <Mark aria-hidden className="size-3.5 shrink-0" weight="bold" />
                              )}
                              <span className="truncate">{time}</span>
                            </span>
                            <span className="block truncate font-bold">
                              <bdi>{x.client}</bdi>
                            </span>
                            {tall >= 54 && (
                              <span className="line-clamp-2 text-xs">
                                {!c.person && who ? `${who.name} · ${x.service}` : x.service}
                              </span>
                            )}
                          </>
                        ) : (
                          <span className="flex w-full items-center gap-1 truncate text-xs">
                            {Mark && <Mark aria-hidden className="size-3 shrink-0" weight="bold" />}
                            {time}
                            <b dir="auto" className="truncate">
                              {x.client}
                            </b>
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              );
            })}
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
                {!isSameDay(drop.start, new Date(drop.item.startsAt)) && (
                  <>
                    {show.day(drop.start)}
                    <br />
                  </>
                )}
                <bdi dir="ltr">
                  {show.time(drop.item.startsAt)} → <b>{show.time(drop.start)}</b>
                </bdi>
                {drop.staffId !== drop.item.staffId &&
                  ` · ${people.find((p) => p.id === drop.staffId)?.name}`}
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
