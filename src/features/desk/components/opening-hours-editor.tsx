import { useState } from "react";

import { Check } from "@/components/icons";
import { OnOff } from "@/features/desk/components/form-parts";
import {
  HoursBar,
  showSpan,
  toMinutes,
  toTime,
  type Span,
} from "@/features/desk/components/hours-bar";
import { useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

export type Hours = {
  weekday: number;
  is_closed: boolean;
  opens_at: string;
  closes_at: string;
  /** Only for someone's working hours: a salon itself has none. */
  pause?: Span | null;
};

export const FRIDAY = 5;

/** What most salons choose: one tap, then slide if it is a little different. */
const IDEAS = [
  ["09:00", "18:00"],
  ["09:00", "19:00"],
  ["10:00", "20:00"],
  ["14:00", "22:00"],
] as const;

export function newWeek(): Hours[] {
  return Array.from({ length: 7 }, (_, weekday) => ({
    weekday,
    is_closed: weekday === FRIDAY,
    opens_at: "09:00",
    closes_at: "19:00",
  }));
}

const span = (day: Hours): Span => ({ from: day.opens_at, to: day.closes_at });
const sameSpan = (a?: Span | null, b?: Span | null) => a?.from === b?.from && a?.to === b?.to;

/** An hour in the middle of the day, on the half hour. */
function middle({ from, to }: Span): Span {
  const start = Math.round((toMinutes(from) + toMinutes(to) - 60) / 2 / 30) * 30;
  const lunch = 13 * 60;
  const best = lunch >= toMinutes(from) + 60 && lunch + 120 <= toMinutes(to) ? lunch : start;
  return { from: toTime(best), to: toTime(best + 60) };
}

const inside = (pause: Span | null | undefined, hours: Span) =>
  pause &&
  toMinutes(pause.from) >= toMinutes(hours.from) &&
  toMinutes(pause.to) <= toMinutes(hours.to)
    ? pause
    : null;

/**
 * Tap the open days, slide the hours. One bar for the whole week, or one for each day when they
 * are not all the same.
 */
export function Week({
  week,
  onChange,
  breaks = false,
}: {
  week: Hours[];
  onChange: (week: Hours[]) => void;
  breaks?: boolean;
}) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const open = week.filter((d) => !d.is_closed);
  const model = open[0] ?? { ...week[0], opens_at: "09:00", closes_at: "19:00", pause: null };
  const [apart, setApart] = useState(
    () => !open.every((d) => sameSpan(span(d), span(model)) && sameSpan(d.pause, model.pause)),
  );
  const name = (weekday: number) => show.weekday(new Date(2026, 1, 1 + weekday));

  const change = (weekday: number, values: Partial<Hours>) =>
    onChange(week.map((d) => (d.weekday === weekday ? { ...d, ...values } : d)));
  const everyDay = (values: Partial<Hours>) =>
    onChange(week.map((d) => (d.is_closed ? d : { ...d, ...values })));
  const hoursOf = (day: Hours, next: Span): Partial<Hours> => ({
    opens_at: next.from,
    closes_at: next.to,
    ...(breaks && { pause: inside(day.pause, next) }),
  });

  const pauseOf = (day: Hours, set: (values: Partial<Hours>) => void, label: string) =>
    breaks && (
      <div className="mt-4 space-y-2">
        <OnOff
          label={t("break")}
          about={day.pause ? undefined : t("break_about")}
          on={Boolean(day.pause)}
          onChange={(on) => set({ pause: on ? middle(span(day)) : null })}
        />
        {day.pause && (
          <HoursBar
            name={`${label}, ${t("break")}`}
            value={day.pause}
            within={span(day)}
            fine
            onChange={(pause) => set({ pause })}
          />
        )}
      </div>
    );

  return (
    <div className="space-y-7">
      <fieldset>
        <legend className="mb-3 text-lg font-semibold">{t("hours_which_days")}</legend>
        <div className="grid grid-cols-3 gap-2 min-[420px]:grid-cols-4 sm:grid-cols-7">
          {week.map((d) => (
            <button
              key={d.weekday}
              type="button"
              aria-pressed={!d.is_closed}
              onClick={() =>
                change(d.weekday, {
                  is_closed: !d.is_closed,
                  // A closed day opens with the hours of the others.
                  ...(d.is_closed && {
                    opens_at: model.opens_at,
                    closes_at: model.closes_at,
                    ...(breaks && { pause: model.pause }),
                  }),
                })
              }
              className={cn(
                "press flex min-h-16 flex-col items-center justify-center rounded-2xl border px-1 text-center font-semibold first-letter:uppercase",
                d.is_closed
                  ? "bg-card text-muted-foreground"
                  : "border-primary bg-primary text-primary-foreground",
              )}
            >
              <span className="first-letter:uppercase">{name(d.weekday)}</span>
              {d.is_closed ? (
                <span className="text-sm font-normal">{t("closed")}</span>
              ) : (
                <Check aria-hidden className="size-5" />
              )}
            </button>
          ))}
        </div>
      </fieldset>

      {open.length > 0 && (
        <section>
          <h3 className="mb-3 text-lg font-semibold">{t("hours_which_hours")}</h3>
          {open.length > 1 && (
            <OnOff
              label={t("hours_all_same")}
              on={!apart}
              onChange={(same) => {
                setApart(!same);
                if (same)
                  everyDay({
                    opens_at: model.opens_at,
                    closes_at: model.closes_at,
                    ...(breaks && { pause: model.pause }),
                  });
              }}
            />
          )}

          {!apart || open.length === 1 ? (
            <div className="mt-3 rounded-3xl border bg-card p-4">
              <div className="mb-3 flex flex-wrap gap-2" dir="ltr">
                {IDEAS.map(([from, to]) => {
                  const on = model.opens_at === from && model.closes_at === to;
                  return (
                    <button
                      key={from + to}
                      type="button"
                      aria-pressed={on}
                      onClick={() => everyDay(hoursOf(model, { from, to }))}
                      className={cn(
                        "press min-h-11 rounded-full border px-4 font-semibold tabular-nums",
                        on && "border-primary bg-primary text-primary-foreground",
                      )}
                    >
                      {from} – {to}
                    </button>
                  );
                })}
              </div>
              <HoursBar
                name={t("hours_which_hours")}
                value={span(model)}
                pause={model.pause}
                fine
                onChange={(next) => everyDay(hoursOf(model, next))}
              />
              {pauseOf(model, everyDay, t("hours_all_same"))}
            </div>
          ) : (
            <ul className="mt-3 space-y-3">
              {open.map((d) => (
                <li key={d.weekday} className="rounded-3xl border bg-card p-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="text-lg font-semibold first-letter:uppercase">
                      {name(d.weekday)}
                    </span>
                    <bdi dir="ltr" className="font-semibold tabular-nums">
                      {showSpan(span(d))}
                    </bdi>
                  </div>
                  <HoursBar
                    name={name(d.weekday)}
                    value={span(d)}
                    pause={d.pause}
                    onChange={(next) => change(d.weekday, hoursOf(d, next))}
                  />
                  {pauseOf(d, (values) => change(d.weekday, values), name(d.weekday))}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
