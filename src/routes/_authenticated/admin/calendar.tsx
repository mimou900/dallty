import { useMemo } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { addDays, addMonths, isSameDay, startOfDay, startOfMonth } from "date-fns";
import { ChevronDown, ChevronLeft, ChevronRight } from "@/components/icons";

import { CalendarGrid } from "@/features/desk/components/calendar-grid";
import { daysOf, VIEWS, type CalendarView } from "@/features/desk/calendar-layout";
import { useCalendar, type CalendarPerson } from "@/features/desk/use-calendar";
import type { BookingItem } from "@/features/desk/use-booking-item";
import { dayFromKey, dayKey, useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

type Search = { day?: string; view?: Exclude<CalendarView, "day">; who?: string };

export const Route = createFileRoute("/_authenticated/admin/calendar")({
  validateSearch: (search: Record<string, unknown>): Search => ({
    day:
      typeof search.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search.day)
        ? search.day
        : undefined,
    view: VIEWS.find((v) => v === search.view && v !== "day") as Search["view"],
    who: typeof search.who === "string" ? search.who : undefined,
  }),
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: CalendarPage,
});

const VIEW_NAMES = {
  day: "cal_day",
  "3days": "cal_3days",
  week: "cal_week",
  month: "cal_month",
} as const;

/** The salon's calendar: a day with a column per person, several days, or the month. */
function CalendarPage() {
  const { t } = useTranslation("desk");
  const { t: tBooking } = useTranslation("booking");
  const show = useDeskDate();
  const navigate = Route.useNavigate();
  const { day: key, view = "day", who } = Route.useSearch();
  const day = useMemo(() => (key ? dayFromKey(key) : startOfDay(new Date())), [key]);
  const days = useMemo(() => daysOf(view, day), [view, day]);
  const { items, people, isError, isReady, isEmpty } = useCalendar(days);

  const chosen = view === "day" ? undefined : people.find((p) => p.id === who);
  const shown = chosen ? [chosen] : people;
  const seen = chosen ? items.filter((x) => x.staffId === chosen.id) : items;

  const go = (change: Partial<{ day: Date; view: CalendarView; who?: string }>) => {
    const next = change.view ?? view;
    void navigate({
      search: {
        day: change.day ? dayKey(change.day) : key,
        view: next === "day" ? undefined : next,
        who: "who" in change ? change.who : who,
      },
      replace: true,
    });
  };
  const step = (way: 1 | -1) =>
    go({
      day:
        view === "month"
          ? addMonths(startOfMonth(day), way)
          : addDays(day, way * { day: 1, "3days": 3, week: 7 }[view]),
    });

  const hasToday = days.some((d) => isSameDay(d, new Date()));
  const title =
    view === "month"
      ? show.month(day)
      : view === "day"
        ? show.shortDay(day)
        : show.dates(days[0], days[days.length - 1]);

  return (
    <>
      <h1 className="sr-only">{tBooking("nav_calendar")}</h1>
      <div className="mb-3 grid gap-2 lg:flex lg:items-center lg:justify-between">
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={hasToday}
            onClick={() => go({ day: startOfDay(new Date()) })}
            className="press min-h-11 shrink-0 rounded-full border bg-card px-4 font-semibold disabled:opacity-50"
          >
            {t("today")}
          </button>
          <div className="flex min-w-0 flex-1 items-center rounded-full border bg-card lg:flex-none">
            <button
              type="button"
              aria-label={t("cal_earlier")}
              onClick={() => step(-1)}
              className="press grid size-11 shrink-0 place-items-center"
            >
              <ChevronLeft className="size-5 rtl:rotate-180" />
            </button>
            <label className="relative flex min-h-11 min-w-0 flex-1 items-center justify-center gap-1 font-semibold lg:min-w-52">
              <span className="truncate first-letter:uppercase">{title}</span>
              <ChevronDown aria-hidden className="size-4 shrink-0" />
              <input
                type="date"
                aria-label={t("other_day")}
                value={dayKey(day)}
                onClick={(e) => e.currentTarget.showPicker?.()}
                onChange={(e) => e.target.value && go({ day: dayFromKey(e.target.value) })}
                className="absolute inset-0 w-full cursor-pointer opacity-0"
              />
            </label>
            <button
              type="button"
              aria-label={t("cal_later")}
              onClick={() => step(1)}
              className="press grid size-11 shrink-0 place-items-center"
            >
              <ChevronRight className="size-5 rtl:rotate-180" />
            </button>
          </div>
        </div>
        <div className="grid grid-cols-4 rounded-full bg-secondary p-1 lg:w-96">
          {VIEWS.map((v) => (
            <button
              key={v}
              type="button"
              aria-pressed={v === view}
              onClick={() => go({ view: v })}
              className={cn(
                "min-h-10 rounded-full px-1 text-sm font-semibold",
                v === view && "bg-card shadow-sm",
              )}
            >
              {t(VIEW_NAMES[v])}
            </button>
          ))}
        </div>
      </div>
      {view !== "day" && people.length > 1 && (
        <div className="scrollbar-hide -mx-4 mb-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:px-0">
          <PersonChip on={!chosen} onClick={() => go({ who: undefined })}>
            {t("cal_everyone")}
          </PersonChip>
          {people.map((p) => (
            <PersonChip
              key={p.id}
              on={chosen?.id === p.id}
              color={p.color}
              onClick={() => go({ who: p.id })}
            >
              {p.name}
            </PersonChip>
          ))}
        </div>
      )}
      {isError ? (
        <p role="alert" className="py-8 text-center text-lg">
          {t("load_error")}
        </p>
      ) : isEmpty ? (
        <p className="py-8 text-center text-lg">{t("no_team")}</p>
      ) : !isReady ? (
        <div className="h-96 animate-pulse rounded-3xl bg-muted" />
      ) : view === "month" ? (
        <Month days={days} items={seen} people={people} />
      ) : (
        <CalendarGrid
          days={days}
          people={shown}
          items={seen}
          onDay={(d) => go({ day: d, view: "day" })}
          onPerson={(id) => go({ view: "week", who: id })}
        />
      )}
    </>
  );
}

function PersonChip({
  on,
  color,
  onClick,
  children,
}: {
  on: boolean;
  color?: string;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "press flex min-h-11 shrink-0 items-center gap-2 rounded-full border px-4 font-semibold",
        on ? "border-primary bg-primary text-primary-foreground" : "bg-card",
      )}
    >
      {color && <span aria-hidden className="size-4 rounded-full" style={{ background: color }} />}
      {children}
    </button>
  );
}

/** How full each day is, and on a computer the first appointments too. Tap a day to open it. */
function Month({
  days,
  items,
  people,
}: {
  days: Date[];
  items: BookingItem[];
  people: CalendarPerson[];
}) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const byDay = new Map<string, BookingItem[]>();
  for (const x of items) {
    const key = dayKey(new Date(x.startsAt));
    byDay.set(key, [...(byDay.get(key) ?? []), x]);
  }
  const today = dayKey(new Date());

  return (
    <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
      {[0, 1, 2, 3, 4, 5, 6].map((w) => (
        <span key={w} className="truncate pb-1 text-center text-sm text-muted-foreground">
          {show.weekday(new Date(2026, 1, 1 + w), "short")}
        </span>
      ))}
      {days.map((d, i) => {
        const key = dayKey(d);
        const list = byDay.get(key) ?? [];
        return (
          <Link
            key={key}
            to="/admin/calendar"
            search={{ day: key }}
            aria-label={`${show.day(d)}. ${t("count", { v1: list.length })}`}
            style={i === 0 ? { gridColumnStart: d.getDay() + 1 } : undefined}
            className={cn(
              "press flex h-17 flex-col items-center gap-1 overflow-hidden rounded-2xl border p-1 pt-1.5 lg:h-31 lg:items-stretch lg:p-1.5",
              list.length ? "bg-card" : "bg-secondary/40",
            )}
          >
            <span
              className={cn(
                "grid size-7 shrink-0 place-items-center rounded-full font-semibold",
                key === today && "bg-primary text-primary-foreground",
              )}
            >
              {d.getDate()}
            </span>
            {list.length > 0 && (
              <span className="grid h-6 min-w-6 place-items-center rounded-full bg-primary-surface px-1.5 text-sm font-semibold lg:hidden">
                {list.length}
              </span>
            )}
            <span className="hidden space-y-0.5 text-xs text-[#101828] lg:block">
              {list.slice(0, 3).map((x) => (
                <span
                  key={x.id}
                  className="block truncate rounded px-1 py-0.5"
                  style={{ background: people.find((p) => p.id === x.staffId)?.color }}
                >
                  <bdi className="tabular-nums">{show.time(x.startsAt)}</bdi> <b>{x.client}</b>
                </span>
              ))}
              {list.length > 3 && (
                <span className="block px-1 font-semibold text-foreground">+{list.length - 3}</span>
              )}
            </span>
          </Link>
        );
      })}
    </div>
  );
}
