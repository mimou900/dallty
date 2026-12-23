import { Button } from "@/components/ui/button";
import { timeList, useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { asOptions, SelectField } from "@/components/shared/select-field";

export type Hours = { weekday: number; is_closed: boolean; opens_at: string; closes_at: string };

export function Week({ week, onChange }: { week: Hours[]; onChange: (week: Hours[]) => void }) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const change = (weekday: number, values: Partial<Hours>) =>
    onChange(week.map((d) => (d.weekday === weekday ? { ...d, ...values } : d)));
  const first = week.find((d) => !d.is_closed);

  return (
    <div className="space-y-3">
      {week.map((d) => {
        const name = show.weekday(new Date(2026, 1, 1 + d.weekday));
        return (
          <div key={d.weekday} className="rounded-2xl border bg-card p-1.5">
            <button
              type="button"
              role="switch"
              aria-checked={!d.is_closed}
              onClick={() => change(d.weekday, { is_closed: !d.is_closed })}
              className="press flex min-h-13 w-full items-center justify-between rounded-xl px-3 text-lg font-semibold"
            >
              <span className="first-letter:uppercase">{name}</span>
              <span
                className={
                  d.is_closed
                    ? "rounded-full bg-secondary px-4 py-1.5"
                    : "rounded-full bg-primary px-4 py-1.5 text-primary-foreground"
                }
              >
                {t(d.is_closed ? "closed" : "open")}
              </span>
            </button>
            {!d.is_closed && (
              <div className="grid grid-cols-2 gap-2 p-1.5">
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
            )}
          </div>
        );
      })}
      {first && (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="w-full"
          onClick={() =>
            onChange(
              week.map((d) =>
                d.is_closed ? d : { ...d, opens_at: first.opens_at, closes_at: first.closes_at },
              ),
            )
          }
        >
          {t("same_hours")}
        </Button>
      )}
    </div>
  );
}
