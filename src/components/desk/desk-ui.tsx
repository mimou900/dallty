import { useEffect, useRef, useState, type ReactNode } from "react";
import { addDays, isSameDay, startOfDay } from "date-fns";
import { CalendarDays } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useDateFormat } from "@/hooks/use-date-format";
import { dateFnsLocaleFor, useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

export function DeskHeader({
  title,
  subtitle,
  action,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-h2 first-letter:uppercase">{title}</h1>
        {subtitle && (
          <p className="mt-1 text-muted-foreground first-letter:uppercase">{subtitle}</p>
        )}
      </div>
      {action}
    </header>
  );
}

/** One choice out of a few. A row that scrolls sideways rather than wrapping. */
export function Choices<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (value: T) => void;
  options: { value: T; label: ReactNode }[];
  label: string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("scrollbar-hide -mx-4 flex gap-2 overflow-x-auto px-4", className)}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={cn(
            "min-h-11 shrink-0 whitespace-nowrap rounded-full border px-4 font-medium transition-colors",
            o.value === value
              ? "border-primary bg-primary text-primary-foreground"
              : "bg-card hover:border-primary",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** "10:00 – 10:45", always read left to right, also inside Arabic text. */
export function TimeRange({ from, to }: { from: string; to: string }) {
  const fd = useDateFormat();
  return (
    <bdi dir="ltr" className="whitespace-nowrap tabular-nums">
      {fd(new Date(from), "HH:mm")} – {fd(new Date(to), "HH:mm")}
    </bdi>
  );
}

export function Initials({ name, className }: { name: string; className?: string }) {
  const letters = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-11 shrink-0 place-items-center rounded-full bg-secondary font-semibold",
        className,
      )}
    >
      {letters || "?"}
    </span>
  );
}

/** Two weeks of days in a row, plus a calendar for anything further. */
export function DayStrip({
  day,
  onChange,
  allowPast = false,
}: {
  day: Date;
  onChange: (day: Date) => void;
  allowPast?: boolean;
}) {
  const { t } = useTranslation("desk");
  const fd = useDateFormat();
  const { lang } = useLocale();
  const [open, setOpen] = useState(false);
  const active = useRef<HTMLButtonElement>(null);
  const today = startOfDay(new Date());
  const near = day >= today && day < addDays(today, 14);
  const days = Array.from({ length: 14 }, (_, i) => addDays(near ? today : day, i));

  useEffect(() => {
    active.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [day]);

  return (
    <div className="scrollbar-hide -mx-4 flex gap-2 overflow-x-auto px-4">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger
          aria-label={t("pick_date")}
          className="grid min-h-16 w-14 shrink-0 place-items-center rounded-2xl border bg-card hover:border-primary"
        >
          <CalendarDays className="size-5" />
        </PopoverTrigger>
        <PopoverContent align="start" className="w-auto p-2">
          <Calendar
            mode="single"
            locale={dateFnsLocaleFor(lang)}
            selected={day}
            defaultMonth={day}
            disabled={allowPast ? undefined : { before: today }}
            onSelect={(d) => {
              if (!d) return;
              onChange(startOfDay(d));
              setOpen(false);
            }}
          />
        </PopoverContent>
      </Popover>
      {days.map((d) => {
        const selected = isSameDay(d, day);
        return (
          <button
            key={+d}
            ref={selected ? active : undefined}
            type="button"
            aria-pressed={selected}
            aria-label={fd(d, "EEEE d MMMM")}
            onClick={() => onChange(d)}
            className={cn(
              "flex min-h-16 w-14 shrink-0 flex-col items-center justify-center rounded-2xl border transition-colors",
              selected
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-card hover:border-primary",
            )}
          >
            <span className="text-xs">{isSameDay(d, today) ? t("today_short") : fd(d, "EEE")}</span>
            <span className="text-lg font-semibold leading-tight">{fd(d, "d")}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Every half hour of a day, plus the current value if it is something else. */
export function TimeSelect({
  value,
  onChange,
  label,
  id,
  invalid,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  id: string;
  invalid?: boolean;
}) {
  const options = Array.from(
    { length: 48 },
    (_, i) => `${String(i >> 1).padStart(2, "0")}:${i % 2 ? "30" : "00"}`,
  );
  if (value && !options.includes(value)) options.push(value);
  options.sort();
  return (
    <div className="min-w-0 flex-1">
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold">
        {label}
      </label>
      <select
        id={id}
        value={value}
        aria-invalid={invalid || undefined}
        onChange={(e) => onChange(e.target.value)}
        className="field tabular-nums"
      >
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </div>
  );
}

export function ListLoading({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-hidden className="space-y-3">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-20 animate-pulse rounded-3xl bg-muted" />
      ))}
    </div>
  );
}

export function LoadFailed({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation("desk");
  return (
    <div className="rounded-3xl border bg-card p-6 text-center">
      <p className="font-semibold">{t("load_failed")}</p>
      <Button variant="outline" className="mt-4" onClick={onRetry}>
        {t("try_again")}
      </Button>
    </div>
  );
}
