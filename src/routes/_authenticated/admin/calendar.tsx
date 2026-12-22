import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { addDays, addMonths, endOfDay, endOfMonth, startOfMonth } from "date-fns";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";

import { DayBoard } from "@/components/admin/day-board";
import { useManagedBookings, useManagedBusinesses } from "@/lib/admin";
import { dayFromKey, dayKey, useDeskDate } from "@/lib/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/calendar")({
  validateSearch: (search: Record<string, unknown>): { day?: string } =>
    typeof search.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search.day)
      ? { day: search.day }
      : {},
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: CalendarPage,
});

/** The week starts on Sunday, as it does for work in Algeria. */
const WEEK = [0, 1, 2, 3, 4, 5, 6];

/** The month at a glance: how many clients each day. Tap a day to open it. */
function CalendarPage() {
  const { t } = useTranslation("desk");
  const { day } = Route.useSearch();
  if (day)
    return (
      <DayBoard key={day} start={dayFromKey(day)}>
        <Link
          to="/admin/calendar"
          className="inline-flex min-h-11 items-center gap-2 font-semibold"
        >
          <ArrowLeft className="size-5 rtl:rotate-180" /> {t("cal_month")}
        </Link>
      </DayBoard>
    );
  return <Month />;
}

function Month() {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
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
                count ? "bg-pink-soft" : "bg-secondary/50",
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
