import { useState } from "react";

import { ChevronDown } from "@/components/icons";
import { asOptions, SelectField } from "@/components/shared/select-field";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { timeList, useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

export type Hours = { weekday: number; is_closed: boolean; opens_at: string; closes_at: string };

export const FRIDAY = 5;
const SUNDAY = 0;

/** What most salons choose, so nobody has to look through a list of forty-eight times. */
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

function Chip({
  on,
  disabled,
  onClick,
  children,
}: {
  on: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "press min-h-12 rounded-full border px-4 font-semibold tabular-nums",
        on ? "border-primary bg-primary text-primary-foreground" : "bg-card",
      )}
    >
      {children}
    </button>
  );
}

/** One tap sets the same hours on every open day. */
export function HourIdeas({
  value,
  disabled,
  onPick,
}: {
  value: { from: string; to: string } | null;
  disabled?: boolean;
  onPick: (from: string, to: string) => void;
}) {
  const { t } = useTranslation("desk");
  return (
    <fieldset>
      <legend className="mb-2 text-lg font-semibold">{t("hours_ideas")}</legend>
      <div className="flex flex-wrap gap-2" dir="ltr">
        {IDEAS.map(([from, to]) => (
          <Chip
            key={from + to}
            disabled={disabled}
            on={value?.from === from && value.to === to}
            onClick={() => onPick(from, to)}
          >{`${from} – ${to}`}</Chip>
        ))}
      </div>
    </fieldset>
  );
}

export function Week({ week, onChange }: { week: Hours[]; onChange: (week: Hours[]) => void }) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const [opened, setOpened] = useState<number | null>(null);
  const change = (weekday: number, values: Partial<Hours>) =>
    onChange(week.map((d) => (d.weekday === weekday ? { ...d, ...values } : d)));

  const open = week.filter((d) => !d.is_closed);
  const closed = week.filter((d) => d.is_closed).map((d) => d.weekday);
  const first = open[0];
  const same = open.every((d) => d.opens_at === first.opens_at && d.closes_at === first.closes_at);
  const everyOpenDay = (opens_at: string, closes_at: string) =>
    onChange(week.map((d) => ({ ...d, opens_at, closes_at })));

  return (
    <div className="space-y-6">
      <HourIdeas
        value={first && same ? { from: first.opens_at, to: first.closes_at } : null}
        onPick={everyOpenDay}
      />
      <fieldset>
        <legend className="mb-2 text-lg font-semibold">{t("hours_days")}</legend>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["hours_every_day", []],
              ["hours_no_friday", [FRIDAY]],
              ["hours_no_sunday", [SUNDAY]],
            ] as const
          ).map(([label, off]) => (
            <Chip
              key={label}
              on={closed.length === off.length && off.every((day) => closed.includes(day))}
              onClick={() =>
                onChange(
                  week.map((d) => ({
                    ...d,
                    is_closed: off.some((day) => day === d.weekday),
                    // A day that was closed opens with the hours of the others.
                    ...(d.is_closed &&
                      first && { opens_at: first.opens_at, closes_at: first.closes_at }),
                  })),
                )
              }
            >
              {t(label)}
            </Chip>
          ))}
        </div>
      </fieldset>

      <ul className="divide-y rounded-3xl border bg-card">
        {week.map((d) => {
          const name = show.weekday(new Date(2026, 1, 1 + d.weekday));
          const editing = opened === d.weekday && !d.is_closed;
          const wrong = !d.is_closed && d.opens_at >= d.closes_at;
          return (
            <li key={d.weekday} className="px-4 py-1">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={d.is_closed}
                  aria-expanded={d.is_closed ? undefined : editing}
                  onClick={() => setOpened(editing ? null : d.weekday)}
                  className="flex min-h-13 min-w-0 flex-1 items-center gap-2 text-start"
                >
                  <span className="min-w-0 flex-1 text-lg font-semibold first-letter:uppercase">
                    {name}
                  </span>
                  {d.is_closed ? (
                    <span className="text-muted-foreground">{t("closed")}</span>
                  ) : (
                    <>
                      <bdi
                        dir="ltr"
                        className={cn("tabular-nums", wrong && "font-semibold text-destructive")}
                      >
                        {d.opens_at} – {d.closes_at}
                      </bdi>
                      <ChevronDown
                        aria-hidden
                        className={cn("size-5 shrink-0", editing && "rotate-180")}
                      />
                    </>
                  )}
                </button>
                <Switch
                  checked={!d.is_closed}
                  aria-label={name}
                  onCheckedChange={(on) =>
                    change(d.weekday, {
                      is_closed: !on,
                      ...(on && first && { opens_at: first.opens_at, closes_at: first.closes_at }),
                    })
                  }
                />
              </div>
              {editing && (
                <div className="space-y-2 pb-3 pt-1">
                  <div className="grid grid-cols-2 gap-2">
                    {(["opens_at", "closes_at"] as const).map((key) => (
                      <SelectField
                        key={key}
                        hideLabel
                        label={`${name}, ${t(key === "opens_at" ? "from" : "to")}`}
                        value={d[key]}
                        onChange={(v) => change(d.weekday, { [key]: v })}
                        options={asOptions(timeList(d[key]))}
                        className="h-14 text-lg tabular-nums"
                      />
                    ))}
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-full"
                    onClick={() => {
                      everyOpenDay(d.opens_at, d.closes_at);
                      setOpened(null);
                    }}
                  >
                    {t("same_hours")}
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
