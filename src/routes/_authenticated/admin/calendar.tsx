import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { addDays, addMonths, endOfDay, endOfMonth, startOfDay, startOfMonth } from "date-fns";
import { ChevronLeft, ChevronRight } from "@/components/icons";

import { DayGrid } from "@/features/desk/components/day-grid";
import { DayStrip } from "@/features/desk/components/day-strip";
import { useManagedBusinesses } from "@/features/desk/queries/businesses";
import { useManagedBookings } from "@/features/desk/queries/bookings";
import { dayFromKey, dayKey, useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/calendar")({
  validateSearch: (search: Record<string, unknown>): { day?: string; view?: "month" } => ({
    day:
      typeof search.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search.day)
        ? search.day
        : undefined,
    view: search.view === "month" ? "month" : undefined,
  }),
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: CalendarPage,
});

/** The week starts on Sunday, as it does for work in Algeria. */
const WEEK = [0, 1, 2, 3, 4, 5, 6];

/** A day hour by hour, or the month at a glance. */
function CalendarPage() {
  const { t } = useTranslation("desk");
  const { t: tBooking } = useTranslation("booking");
  const show = useDeskDate();
  const navigate = Route.useNavigate();
  const { day: key, view } = Route.useSearch();
  const day = useMemo(() => (key ? dayFromKey(key) : startOfDay(new Date())), [key]);
  const month = view === "month";
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-h2">{tBooking("nav_calendar")}</h1>
          {!month && <p className="truncate text-lg first-letter:uppercase">{show.day(day)}</p>}
        </div>
        <div className="flex shrink-0 rounded-2xl bg-secondary p-1">
          {[false, true].map((m) => (
            <button
              key={String(m)}
              type="button"
              aria-pressed={m === month}
              onClick={() =>
                void navigate({ search: m ? { day: key, view: "month" } : { day: key } })
              }
              className={cn(
                "min-h-11 rounded-xl px-4 font-semibold",
                m === month && "bg-card shadow-sm",
              )}
            >
              {t(m ? "cal_month" : "day")}
            </button>
          ))}
        </div>
      </div>
      {month ? (
        <Month start={day} />
      ) : (
        <>
          <DayStrip
            day={day}
            className="mb-3"
            onChange={(d) => void navigate({ search: { day: dayKey(d) }, replace: true })}
          />
          <DayGrid day={day} />
        </>
      )}
    </>
  );
}

function Month({ start }: { start: Date }) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const [month, setMonth] = useState(() => startOfMonth(start));
  const businesses = useManagedBusinesses();
  const ids = useMemo(() => (businesses.data ?? []).map((b) => b.id), [businesses.data]);
  const bookings = useManagedBookings(
    ids,
    month.toISOString(),
    endOfDay(endOfMonth(month)).toISOString(),
  );
  const counts = new Map<string, number>();
  for (const b of bookings.data ?? []) {
    if (!["confirmed", "completed", "pending"].includes(b.status)) continue;
    const key = dayKey(new Date(b.starts_at));
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const days = Array.from({ length: endOfMonth(month).getDate() }, (_, i) => addDays(month, i));
  const today = dayKey(new Date());

  return (
    <div className="mx-auto max-w-2xl">
      <div className="flex items-center justify-between">
        <button
          type="button"
          aria-label={t("cal_before")}
          onClick={() => setMonth(addMonths(month, -1))}
          className="press grid size-13 place-items-center rounded-full bg-secondary"
        >
          <ChevronLeft className="size-6 rtl:rotate-180" />
        </button>
        <h2 className="text-h2 first-letter:uppercase">{show.month(month)}</h2>
        <button
          type="button"
          aria-label={t("cal_after")}
          onClick={() => setMonth(addMonths(month, 1))}
          className="press grid size-13 place-items-center rounded-full bg-secondary"
        >
          <ChevronRight className="size-6 rtl:rotate-180" />
        </button>
      </div>
      {bookings.isError && (
        <p role="alert" className="mt-4 text-center text-lg font-semibold text-destructive">
          {t("load_error")}
        </p>
      )}
      <div className="mt-5 grid grid-cols-7 gap-1.5 text-center">
        {WEEK.map((w) => (
          <span key={w} className="pb-1 text-sm text-muted-foreground">
            {show.weekday(new Date(2026, 1, 1 + w), "short")}
          </span>
        ))}
        {days.map((d, i) => {
          const key = dayKey(d);
          const count = counts.get(key) ?? 0;
          return (
            <Link
              key={key}
              to="/admin/calendar"
              search={{ day: key }}
              aria-label={`${show.day(d)}. ${t("count", { v1: count })}`}
              style={i === 0 ? { gridColumnStart: d.getDay() + 1 } : undefined}
              className={cn(
                "press flex h-17 flex-col items-center justify-center gap-1 rounded-2xl text-lg font-semibold",
                count ? "bg-primary-surface" : "bg-secondary/50",
                key === today && "ring-2 ring-primary",
              )}
            >
              {d.getDate()}
              {count > 0 && (
                <span className="grid h-6 min-w-6 place-items-center rounded-full bg-primary px-1.5 text-sm text-primary-foreground">
                  {count}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
