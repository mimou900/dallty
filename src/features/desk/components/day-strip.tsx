import { addDays, isSameDay, startOfDay } from "date-fns";
import { CalendarDays } from "@/components/icons";

import { dayFromKey, dayKey, useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

const DAYS_SHOWN = 14;

/** Two weeks of days to tap, and the phone's own date picker for any other. */
export function DayStrip({
  day,
  onChange,
  className,
  futureOnly = false,
}: {
  day: Date;
  onChange: (day: Date) => void;
  className?: string;
  futureOnly?: boolean;
}) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const today = startOfDay(new Date());
  const inStrip = day >= today && day < addDays(today, DAYS_SHOWN);
  return (
    <div
      className={cn(
        "scrollbar-hide -mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0",
        className,
      )}
    >
      {Array.from({ length: DAYS_SHOWN }, (_, i) => addDays(today, i)).map((d) => {
        const on = isSameDay(d, day);
        return (
          <button
            key={dayKey(d)}
            type="button"
            aria-pressed={on}
            aria-label={show.day(d)}
            onClick={() => onChange(d)}
            className={cn(
              "press flex h-18 min-w-15 shrink-0 px-2 flex-col items-center justify-center rounded-2xl border",
              on ? "border-primary bg-primary text-primary-foreground" : "bg-card",
            )}
          >
            <span className="text-sm">{show.weekday(d, "short")}</span>
            <span className="text-xl font-semibold">{d.getDate()}</span>
          </button>
        );
      })}
      <label
        className={cn(
          "relative flex h-18 shrink-0 flex-col items-center justify-center rounded-2xl border px-4 text-sm font-semibold",
          inStrip ? "bg-card" : "border-primary bg-primary text-primary-foreground",
        )}
      >
        <CalendarDays className="mb-1 size-5" />
        {inStrip ? t("other_day") : show.shortDay(day)}
        <input
          type="date"
          aria-label={t("other_day")}
          value={dayKey(day)}
          min={futureOnly ? dayKey(today) : undefined}
          onClick={(e) => e.currentTarget.showPicker?.()}
          onChange={(e) => e.target.value && onChange(dayFromKey(e.target.value))}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </label>
    </div>
  );
}
