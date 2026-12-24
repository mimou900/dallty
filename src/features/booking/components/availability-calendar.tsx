import { useMemo } from "react";
import { addDays, format, isSameDay } from "date-fns";
import { ChevronLeft, ChevronRight, Loader } from "@/components/icons";
import { useTranslation } from "@/lib/i18n/hooks";
import { useDateFormat } from "@/hooks/use-date-format";

export type DayStatus = "open" | "limited" | "full" | "closed" | "timeoff";

export type DayAvailability = {
  day: string;
  total_slots: number;
  open_slots: number;
  status: DayStatus;
};

const STATUS_KEY = {
  open: "day_open",
  limited: "day_limited",
  full: "day_full",
  closed: "day_closed",
  timeoff: "day_timeoff",
} as const satisfies Record<DayStatus, string>;

const DOT: Record<DayStatus, string> = {
  open: "bg-emerald-500",
  limited: "bg-amber-400",
  full: "bg-rose-500",
  closed: "bg-muted-foreground/40",
  timeoff: "bg-muted-foreground/40",
};

/**
 * Two-week availability calendar. Every date carries a visible status so the
 * customer knows what is bookable before tapping anything.
 */
export function AvailabilityCalendar({
  days = 30,
  windowOffset = 0,
  onPrevWindow,
  onNextWindow,
  data,
  loading,
  value,
  onSelect,
  ready,
}: {
  days?: number;
  /** Days already paged past today via "next 30 days" — 0 means the window starts today. */
  windowOffset?: number;
  onPrevWindow?: () => void;
  onNextWindow?: () => void;
  data: DayAvailability[];
  loading: boolean;
  value: string;
  onSelect: (day: string) => void;
  /** False while service/specialist are still missing. */
  ready: boolean;
}) {
  const { t: tc } = useTranslation("client");
  const formatDate = useDateFormat();
  const dates = useMemo(
    () => Array.from({ length: days }, (_, i) => addDays(new Date(), windowOffset + i)),
    [days, windowOffset],
  );

  const byDay = useMemo(() => {
    const map = new Map<string, DayAvailability>();
    for (const row of data) map.set(row.day, row);
    return map;
  }, [data]);

  const selected = byDay.get(value);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-semibold text-muted-foreground">
        {(["open", "limited", "full", "closed"] as DayStatus[]).map((s) => (
          <span key={s} className="flex items-center gap-1.5">
            <span className={`size-2.5 rounded-full ${DOT[s]}`} />
            {tc(STATUS_KEY[s])}
          </span>
        ))}
        {loading && ready && (
          <span className="flex items-center gap-1.5">
            <Loader className="size-3.5 animate-spin" /> {tc("checking_availability")}
          </span>
        )}
      </div>

      <div className="mt-4 grid grid-cols-3 gap-2.5 sm:grid-cols-5">
        {dates.map((d) => {
          const key = format(d, "yyyy-MM-dd");
          const info = byDay.get(key);
          const status: DayStatus = info?.status ?? "open";
          const known = ready && !loading && Boolean(info);
          const disabled = known && status !== "open" && status !== "limited";
          const active = key === value;
          const today = isSameDay(d, new Date());
          return (
            <button
              key={key}
              type="button"
              disabled={disabled}
              title={known ? tc(STATUS_KEY[status]) : undefined}
              aria-label={`${formatDate(d, "EEEE d MMMM")}${known ? ` — ${tc(STATUS_KEY[status])}` : ""}`}
              aria-pressed={active}
              onClick={() => onSelect(key)}
              className={`press relative rounded-3xl px-1 py-3.5 text-center transition-colors ${
                active ? "bg-primary text-primary-foreground" : "glass"
              } ${disabled ? "cursor-not-allowed opacity-45" : ""}`}
            >
              <span className="block truncate text-sm font-semibold first-letter:uppercase">
                {today ? tc("today") : formatDate(d, "EEEE")}
              </span>
              <span className="mt-0.5 block text-xl font-extrabold">{format(d, "d")}</span>
              <span className="block truncate text-sm opacity-80">{formatDate(d, "MMMM")}</span>
              <span className="mt-1.5 flex h-3 items-center justify-center">
                {known ? (
                  <span
                    className={`size-2.5 rounded-full ${
                      active ? "bg-primary-foreground" : DOT[status]
                    }`}
                  />
                ) : (
                  <span className="size-2.5 animate-pulse rounded-full bg-muted-foreground/25" />
                )}
              </span>
            </button>
          );
        })}
      </div>

      {(onPrevWindow || onNextWindow) && (
        <div className="mt-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onPrevWindow}
            disabled={windowOffset === 0}
            className="press flex min-h-10 items-center gap-1 rounded-2xl glass-soft px-3.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="size-4 rtl:rotate-180" />
            {tc("back")}
          </button>
          <button
            type="button"
            onClick={onNextWindow}
            className="press flex min-h-10 items-center gap-1 rounded-2xl glass-soft px-3.5 text-xs font-bold"
          >
            {tc("next")} {days} {tc("days")}
            <ChevronRight className="size-4 rtl:rotate-180" />
          </button>
        </div>
      )}

      {/* An open day with no numbers: the salon has no calendar here yet. */}
      {ready && !loading && selected && (selected.status !== "open" || selected.open_slots > 0) && (
        <p
          className={`mt-4 rounded-2xl px-4 py-3 text-sm font-semibold ${
            selected.status === "open" || selected.status === "limited"
              ? "bg-primary-surface text-foreground"
              : "bg-gold/15 text-foreground"
          }`}
        >
          {formatDate(new Date(`${selected.day}T00:00:00`), "EEEE d MMMM")} ·{" "}
          {selected.status === "open" || selected.status === "limited"
            ? tc("slot_available", {
                v1: selected.open_slots,
                v2: selected.open_slots === 1 ? "" : "s",
              })
            : tc(STATUS_KEY[selected.status])}
        </p>
      )}
    </div>
  );
}
