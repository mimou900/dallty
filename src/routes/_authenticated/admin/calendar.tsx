import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { addDays, format, isSameDay, startOfDay, startOfWeek } from "date-fns";
import { useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";

import { EmptyState } from "@/components/dallty/empty-state";
import { useDeskActions } from "@/components/desk/desk-provider";
import { Choices, DeskHeader, ListLoading, LoadFailed } from "@/components/desk/desk-ui";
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
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useBreakpoint } from "@/hooks/use-breakpoint";
import { useDateFormat } from "@/hooks/use-date-format";
import { supabase } from "@/integrations/supabase/client";
import { useManagedStaff, useStaffSchedules } from "@/lib/admin";
import {
  useAgenda,
  useChangeAppointment,
  useDesk,
  useServiceName,
  type Appointment,
} from "@/lib/desk";
import { dateFnsLocaleFor, useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/calendar")({
  head: () => ({ meta: [{ title: "Calendar — Dallty" }] }),
  component: CalendarPage,
});

const HOUR = 72; // pixels
const SNAP = 15; // minutes
const minutesOf = (d: Date) => d.getHours() * 60 + d.getMinutes();
const clock = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));

type Column = { key: string; title: string; subtitle?: string; day: Date; staffId: string };
type Move = { appointment: Appointment; startsAt: Date; staffId: string };

/** The day as a time grid: one column per person, or one person's week. Tap an empty
 *  time to add, tap an appointment to open it; with a mouse, drag it to move it. */
function CalendarPage() {
  const { t } = useTranslation("desk");
  const fd = useDateFormat();
  const { lang } = useLocale();
  const desk = useDesk();
  const wide = useBreakpoint() === "desktop";
  const [day, setDay] = useState(() => startOfDay(new Date()));
  const [view, setView] = useState<"day" | "week">("day");
  const [person, setPerson] = useState("all");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [move, setMove] = useState<Move | null>(null);
  const change = useChangeAppointment(() => setMove(null));

  const weekStart = startOfWeek(day, { weekStartsOn: 6 });
  const isWeek = wide && view === "week";
  const from = isWeek ? weekStart : day;
  const to = addDays(from, isWeek ? 7 : 1);
  const agenda = useAgenda(from, to);
  const staffQuery = useManagedStaff(desk.business ? [desk.business.id] : []);
  const staff = (staffQuery.data ?? []).filter((s) => s.is_active);
  const chosen = staff.find((s) => s.id === person) ?? (isWeek ? staff[0] : null);
  const shown = chosen ? [chosen] : staff;

  const columns: Column[] = isWeek
    ? Array.from({ length: 7 }, (_, i) => {
        const d = addDays(weekStart, i);
        return {
          key: `${+d}`,
          title: fd(d, "EEE"),
          subtitle: fd(d, "d"),
          day: d,
          staffId: chosen?.id ?? "",
        };
      })
    : shown.map((s) => ({ key: s.id, title: s.full_name, day, staffId: s.id }));

  const today = startOfDay(new Date());
  const isToday = isSameDay(day, today);
  const step = (dir: 1 | -1) => setDay((d) => addDays(d, dir * (isWeek ? 7 : 1)));
  const title = isWeek
    ? `${fd(weekStart, "d MMM")} – ${fd(addDays(weekStart, 6), "d MMM")}`
    : fd(day, wide ? "EEEE d MMMM" : "EEE d MMMM");

  return (
    <>
      <DeskHeader
        title={t("nav_calendar")}
        action={
          wide && staff.length > 0 ? (
            <Choices
              label={t("view")}
              value={view}
              onChange={setView}
              options={[
                { value: "day", label: t("view_day") },
                { value: "week", label: t("view_week") },
              ]}
            />
          ) : undefined
        }
      />

      <div className="mb-3 flex items-center gap-1">
        <Popover open={pickerOpen} onOpenChange={setPickerOpen}>
          <PopoverTrigger className="-ms-2 flex min-h-11 min-w-0 items-center gap-1.5 rounded-2xl px-2 text-lg font-semibold hover:bg-secondary">
            <span className="truncate first-letter:uppercase">{title}</span>
            <ChevronDown aria-hidden className="size-4 shrink-0" />
          </PopoverTrigger>
          <PopoverContent align="start" className="w-auto p-2">
            <Calendar
              mode="single"
              locale={dateFnsLocaleFor(lang)}
              selected={day}
              defaultMonth={day}
              onSelect={(d) => {
                if (d) setDay(startOfDay(d));
                setPickerOpen(false);
              }}
            />
          </PopoverContent>
        </Popover>
        <span className="flex-1" />
        {!isToday && (
          <Button variant="outline" className="px-4" onClick={() => setDay(today)}>
            {t("nav_today")}
          </Button>
        )}
        <button
          type="button"
          aria-label={t("previous")}
          onClick={() => step(-1)}
          className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-secondary"
        >
          <ChevronLeft className="size-5 rtl:rotate-180" />
        </button>
        <button
          type="button"
          aria-label={t("next")}
          onClick={() => step(1)}
          className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-secondary"
        >
          <ChevronRight className="size-5 rtl:rotate-180" />
        </button>
      </div>

      {!wide && (
        <div className="mb-3 grid grid-cols-7">
          {Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((d) => {
            const on = isSameDay(d, day);
            return (
              <button
                key={+d}
                type="button"
                aria-pressed={on}
                aria-label={fd(d, "EEEE d MMMM")}
                onClick={() => setDay(d)}
                className="flex min-h-14 flex-col items-center justify-center gap-1"
              >
                <span className="text-xs text-muted-foreground">{fd(d, "EEEEEE")}</span>
                <span
                  className={cn(
                    "grid size-9 place-items-center rounded-full font-semibold",
                    on
                      ? "bg-primary text-primary-foreground"
                      : isSameDay(d, today) && "text-primary ring-2 ring-primary",
                  )}
                >
                  {fd(d, "d")}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {staff.length > 1 && (
        <Choices
          className="mb-3"
          label={t("with")}
          value={chosen?.id ?? "all"}
          onChange={setPerson}
          options={[
            ...(isWeek ? [] : [{ value: "all", label: t("everyone") }]),
            ...staff.map((s) => ({ value: s.id, label: s.full_name })),
          ]}
        />
      )}

      {agenda.isError ? (
        <LoadFailed onRetry={() => void agenda.refetch()} />
      ) : desk.isLoading || staffQuery.isPending || agenda.isPending ? (
        <ListLoading rows={6} />
      ) : !staff.length ? (
        <EmptyState prop="chair" title={t("no_team")} subtitle={t("no_team_help")} />
      ) : (
        <Grid
          columns={columns}
          week={isWeek}
          team={staff.length > 1}
          appointments={agenda.data}
          onDrop={(appointment, startsAt, staffId) => setMove({ appointment, startsAt, staffId })}
        />
      )}

      <AlertDialog open={Boolean(move)} onOpenChange={(open) => !open && setMove(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("move_appointment")}</AlertDialogTitle>
            <AlertDialogDescription>
              {move &&
                t("move_question", {
                  name: move.appointment.customerName ?? t("client"),
                  when: fd(move.startsAt, "EEEE d MMMM, HH:mm"),
                })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("go_back")}</AlertDialogCancel>
            <AlertDialogAction
              disabled={change.isPending}
              onClick={() =>
                move &&
                change.mutate({
                  id: move.appointment.id,
                  action: "move",
                  startsAt: move.startsAt.toISOString(),
                  staffId: move.staffId === move.appointment.staffId ? undefined : move.staffId,
                })
              }
            >
              {t("yes_move")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Working hours of the shown people: weekly hours, special days and days off. */
function useWorkingHours(columns: Column[]) {
  const staffIds = [...new Set(columns.map((c) => c.staffId))].sort();
  const from = format(columns[0].day, "yyyy-MM-dd");
  const to = format(columns[columns.length - 1].day, "yyyy-MM-dd");
  const weekly = useStaffSchedules(staffIds);
  const special = useQuery({
    queryKey: ["admin-staff-day-rules", staffIds, from, to],
    queryFn: async () => {
      const [off, hours] = await Promise.all([
        supabase
          .from("staff_time_off")
          .select("staff_id, day, starts_at")
          .in("staff_id", staffIds)
          .gte("day", from)
          .lte("day", to),
        supabase
          .from("staff_branch_day_hours")
          .select("staff_id, day, starts_at, ends_at")
          .in("staff_id", staffIds)
          .gte("day", from)
          .lte("day", to),
      ]);
      if (off.error) throw off.error;
      if (hours.error) throw hours.error;
      return { off: off.data, hours: hours.data };
    },
  });
  return (c: Column): [number, number][] | null => {
    if (!weekly.data || !special.data) return null;
    const key = format(c.day, "yyyy-MM-dd");
    const same = (r: { staff_id: string; day: string }) =>
      r.staff_id === c.staffId && r.day === key;
    if (special.data.off.some((r) => same(r) && !r.starts_at)) return [];
    const own = special.data.hours.filter(same);
    const rows = own.length
      ? own
      : weekly.data.filter((r) => r.staff_id === c.staffId && r.weekday === c.day.getDay());
    return rows
      .map((r): [number, number] => [clock(r.starts_at), clock(r.ends_at)])
      .sort((a, b) => a[0] - b[0]);
  };
}

function Grid({
  columns,
  week,
  team,
  appointments,
  onDrop,
}: {
  columns: Column[];
  week: boolean;
  team: boolean;
  appointments: Appointment[];
  onDrop: (appointment: Appointment, startsAt: Date, staffId: string) => void;
}) {
  const { t } = useTranslation("desk");
  const fd = useDateFormat();
  const serviceName = useServiceName();
  const { add, open } = useDeskActions();
  const scroller = useRef<HTMLDivElement>(null);
  // Where inside the block it was grabbed, so it lands where it looks like it will.
  const dragged = useRef<{ appointment: Appointment; offset: number } | null>(null);
  const hoursOf = useWorkingHours(columns);
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const visible = useMemo(
    () => appointments.filter((a) => a.status !== "cancelled" && a.status !== "no_show"),
    [appointments],
  );
  const hoursByColumn = columns.map((c) => hoursOf(c));
  const starts = [
    ...hoursByColumn.flatMap((h) => h?.map((r) => r[0]) ?? []),
    ...visible.map((a) => minutesOf(new Date(a.startsAt))),
  ];
  const ends = [
    ...hoursByColumn.flatMap((h) => h?.map((r) => r[1]) ?? []),
    ...visible.map((a) => {
      const end = new Date(a.endsAt);
      return isSameDay(end, new Date(a.startsAt)) ? minutesOf(end) : 24 * 60;
    }),
  ];
  const first = Math.max(0, Math.floor(Math.min(9 * 60, ...starts) / 60) - 1);
  const last = Math.min(24, Math.ceil(Math.max(19 * 60, ...ends) / 60) + 1);
  const y = (minutes: number) => ((minutes - first * 60) / 60) * HOUR;
  const height = (last - first) * HOUR;

  const dayKey = columns.map((c) => +c.day).join();
  const target = Math.min(
    ...visible.map((a) => minutesOf(new Date(a.startsAt))),
    ...(columns.some((c) => isSameDay(c.day, now)) ? [minutesOf(now)] : [9 * 60]),
  );
  useEffect(() => {
    scroller.current?.scrollTo({ top: Math.max(0, y(target) - HOUR / 2) });
    // Only when another day is shown, never while someone is reading the grid.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayKey]);

  const timeAt = (
    column: Column,
    event: { clientY: number; currentTarget: HTMLElement },
    offset = 0,
  ) => {
    const box = event.currentTarget.getBoundingClientRect();
    const raw = first * 60 + ((event.clientY - offset - box.top) / HOUR) * 60;
    const at = new Date(column.day);
    at.setHours(0, Math.max(0, Math.round(raw / SNAP) * SNAP), 0, 0);
    return at;
  };

  return (
    <div
      ref={scroller}
      className={cn(
        "relative min-h-80 overflow-auto overscroll-contain rounded-3xl border bg-card lg:h-[calc(100dvh-18rem)]",
        // Ends above the bottom bar; the row of names takes room when there is a team.
        team ? "h-[calc(100dvh-25.5rem)]" : "h-[calc(100dvh-22rem)]",
      )}
    >
      <div className="min-w-fit">
        <div className="sticky top-0 z-20 flex border-b bg-card">
          <div className="sticky start-0 z-10 w-14 shrink-0 bg-card" />
          {(columns.length > 1 || week) &&
            columns.map((c) => (
              <div
                key={c.key}
                className={cn(
                  "min-w-36 flex-1 truncate border-s px-2 py-2.5 text-center font-semibold lg:min-w-28",
                  week && isSameDay(c.day, now) && "text-primary",
                )}
              >
                {c.title} {c.subtitle}
              </div>
            ))}
        </div>

        <div className="flex" style={{ height }}>
          <div className="sticky start-0 z-10 w-14 shrink-0 bg-card text-sm text-muted-foreground">
            {Array.from({ length: last - first - 1 }, (_, i) => (
              <span
                key={i}
                className="absolute end-2 -translate-y-1/2 tabular-nums"
                style={{ top: (i + 1) * HOUR }}
              >
                {String(first + i + 1).padStart(2, "0")}:00
              </span>
            ))}
          </div>

          {columns.map((c, index) => {
            const hours = hoursByColumn[index];
            const closed: [number, number][] = [];
            if (hours) {
              let cursor = first * 60;
              for (const [a, b] of hours) {
                if (a > cursor) closed.push([cursor, a]);
                cursor = Math.max(cursor, b);
              }
              if (cursor < last * 60) closed.push([cursor, last * 60]);
            }
            return (
              // Mouse and touch shortcut; the "Add appointment" button does the same by keyboard.
              <div
                key={c.key}
                className="relative min-w-36 flex-1 cursor-pointer border-s lg:min-w-28"
                onClick={(e) => add({ startsAt: timeAt(c, e, HOUR / 8), staffId: c.staffId })}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!dragged.current) return;
                  const { appointment, offset } = dragged.current;
                  dragged.current = null;
                  const at = timeAt(c, e, offset);
                  if (+at === +new Date(appointment.startsAt) && c.staffId === appointment.staffId)
                    return;
                  onDrop(appointment, at, c.staffId);
                }}
              >
                {closed.map(([a, b]) => (
                  <div
                    key={a}
                    aria-hidden
                    className="absolute inset-x-0 bg-secondary/70"
                    style={{ top: y(a), height: y(b) - y(a) }}
                  />
                ))}
                {Array.from({ length: last - first - 1 }, (_, i) => (
                  <div
                    key={i}
                    aria-hidden
                    className="absolute inset-x-0 border-t"
                    style={{ top: (i + 1) * HOUR }}
                  />
                ))}
                {isSameDay(c.day, now) && (
                  <div
                    aria-hidden
                    className="absolute inset-x-0 z-10 h-0.5 bg-[#e0162b] before:absolute before:-start-1 before:-top-1 before:size-2.5 before:rounded-full before:bg-[#e0162b]"
                    style={{ top: y(minutesOf(now)) }}
                  />
                )}
                {visible
                  .filter((a) => a.staffId === c.staffId && isSameDay(new Date(a.startsAt), c.day))
                  .map((a) => {
                    const start = new Date(a.startsAt);
                    const minutes = (+new Date(a.endsAt) - +start) / 60_000;
                    const h = Math.max(34, (minutes / 60) * HOUR - 2);
                    return (
                      <button
                        key={a.id}
                        type="button"
                        draggable={a.status !== "completed"}
                        onDragStart={(e) => {
                          const top = e.currentTarget.getBoundingClientRect().top;
                          dragged.current = { appointment: a, offset: e.clientY - top };
                        }}
                        onClick={(e) => {
                          e.stopPropagation();
                          open(a);
                        }}
                        className={cn(
                          "absolute inset-x-1 flex flex-col justify-start overflow-hidden rounded-xl border-s-4 px-2 py-1 text-start text-sm leading-tight",
                          a.status === "pending"
                            ? "border-[#e0a800] bg-[#ffe08a] text-[#3d2c00]"
                            : a.status === "completed"
                              ? "border-muted-foreground/40 bg-muted text-muted-foreground"
                              : "border-primary bg-[color-mix(in_oklab,var(--primary)_16%,var(--card))]",
                        )}
                        style={{ top: y(minutesOf(start)) + 1, height: h }}
                      >
                        <span
                          dir="auto"
                          className="block w-full truncate font-semibold rtl:text-right"
                        >
                          {h < 44 && (
                            <bdi className="font-normal tabular-nums">{fd(start, "HH:mm")} </bdi>
                          )}
                          {a.customerName ?? t("client")}
                        </span>
                        {h >= 44 && (
                          <span className="block w-full truncate">
                            <bdi className="tabular-nums">{fd(start, "HH:mm")}</bdi>{" "}
                            {serviceName(a)}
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
  );
}
