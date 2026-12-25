import { SelectField } from "@/components/shared/select-field";
import { useTranslation } from "@/lib/i18n/hooks";

export type Span = { from: string; to: string };

const DAY = 24 * 60;
/** Nobody works, or stops, for less than this. */
const SHORTEST = 30;
const STEP = 30;

/** "09:30" as minutes. The last minute of the day stands for midnight. */
export const toMinutes = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h === 23 && m === 59 ? DAY : h * 60 + m;
};

export const toTime = (minutes: number) =>
  minutes >= DAY
    ? "23:59"
    : `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

/** One end moved, inside `low` and `high`. A start put after the end takes the end with it. */
export function moveEnd(
  { from, to }: Span,
  end: "from" | "to",
  minutes: number,
  low = 0,
  high = DAY,
): Span {
  const a = toMinutes(from);
  if (end === "to") return { from, to: toTime(Math.min(high, Math.max(minutes, a + SHORTEST))) };
  const start = Math.max(low, Math.min(minutes, high - SHORTEST));
  const b = toMinutes(to);
  return {
    from: toTime(start),
    to: toTime(b >= start + SHORTEST ? b : Math.min(high, start + 60)),
  };
}

/** Every half hour that can be chosen, and the one already chosen when it is in between. */
export function timesFor(end: "from" | "to", value: Span, within?: Span): string[] {
  const low = within ? toMinutes(within.from) : 0;
  const high = within ? toMinutes(within.to) : DAY;
  const least = end === "to" ? toMinutes(value.from) + SHORTEST : low;
  const most = end === "to" ? high : high - SHORTEST;
  const all = new Set([toMinutes(value[end])]);
  for (let m = Math.ceil(least / STEP) * STEP; m <= most; m += STEP) all.add(m);
  return [...all].sort((x, y) => x - y).map(toTime);
}

/** The end of the day is midnight. Always 24 hours: a phone's own picker may say AM and PM. */
const say = (time: string) => (time === "23:59" ? "00:00" : time);

/**
 * From when to when: two lists of times, like for an appointment. The end only offers what comes
 * after the start. `within` limits both: a break stays inside the open hours.
 */
export function HoursPick({
  name,
  value,
  within,
  onChange,
}: {
  /** What these hours are of: the title of the list. */
  name: string;
  value: Span;
  within?: Span;
  onChange: (value: Span) => void;
}) {
  const { t } = useTranslation("desk");
  return (
    <div role="group" aria-label={name} className="grid grid-cols-2 gap-3">
      {(["from", "to"] as const).map((end) => (
        <SelectField
          key={end}
          label={t(end)}
          dir="ltr"
          value={value[end]}
          options={timesFor(end, value, within).map((time) => ({ value: time, label: say(time) }))}
          onChange={(time) =>
            onChange(
              moveEnd(
                value,
                end,
                toMinutes(time),
                within ? toMinutes(within.from) : 0,
                within ? toMinutes(within.to) : DAY,
              ),
            )
          }
          className="h-16 text-xl font-semibold tabular-nums"
        />
      ))}
    </div>
  );
}
