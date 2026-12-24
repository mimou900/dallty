import { useRef, type KeyboardEvent, type PointerEvent } from "react";

import { Minus, Plus } from "@/components/icons";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

export type Span = { from: string; to: string };

const DAY = 24 * 60;
/** Finger steps on the bar; the buttons under it go finer. */
const STEP = 30;
const FINE = 15;

/** "09:30" as minutes. The last minute of the day stands for midnight. */
export const toMinutes = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h === 23 && m === 59 ? DAY : h * 60 + m;
};

export const toTime = (minutes: number) =>
  minutes >= DAY
    ? "23:59"
    : `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;

const shown = (minutes: number) => (minutes >= DAY ? "24:00" : toTime(minutes));

export const showSpan = (span: Span) =>
  `${shown(toMinutes(span.from))} – ${shown(toMinutes(span.to))}`;

/**
 * A stretch of the day, set by sliding its two ends. `within` limits it (a break stays inside the
 * open hours); `pause` is only drawn, as the gap it makes.
 */
export function HoursBar({
  name,
  value,
  within,
  pause,
  fine = false,
  onChange,
}: {
  /** What these hours are of, for screen readers. */
  name: string;
  value: Span;
  within?: Span;
  pause?: Span | null;
  /** Also shows big buttons to move each end a quarter of an hour. */
  fine?: boolean;
  onChange: (value: Span) => void;
}) {
  const { t } = useTranslation("desk");
  const track = useRef<HTMLDivElement>(null);
  const from = toMinutes(value.from);
  const to = toMinutes(value.to);
  const low = within ? toMinutes(within.from) : from < 6 * 60 ? 0 : 6 * 60;
  const high = within ? toMinutes(within.to) : DAY;
  const at = (minutes: number) => ((minutes - low) / (high - low)) * 100;

  function move(end: "from" | "to", minutes: number) {
    const next =
      end === "from"
        ? { from: Math.max(within ? low : 0, Math.min(minutes, to - STEP)), to }
        : { from, to: Math.min(high, Math.max(minutes, from + STEP)) };
    if (next.from === from && next.to === to) return;
    onChange({ from: toTime(next.from), to: toTime(next.to) });
  }

  function drag(end: "from" | "to", event: PointerEvent) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const box = track.current!.getBoundingClientRect();
    const minutes = low + ((event.clientX - box.left) / box.width) * (high - low);
    move(end, Math.round(minutes / STEP) * STEP);
  }

  function press(end: "from" | "to", event: KeyboardEvent) {
    const by = { ArrowRight: FINE, ArrowUp: FINE, ArrowLeft: -FINE, ArrowDown: -FINE }[event.key];
    if (!by) return;
    event.preventDefault();
    move(end, (end === "from" ? from : to) + by);
  }

  const marks = [];
  const every = high - low > 8 * 60 ? 3 * 60 : 60;
  for (let m = Math.ceil(low / every) * every; m <= high; m += every) marks.push(m);

  return (
    <div>
      {/* Time runs from left to right in every language, like the hours written next to it. */}
      <div dir="ltr" className="px-5 pb-1 pt-2">
        <div ref={track} className="relative h-11">
          <span className="absolute -inset-x-2 top-1/2 h-4 -translate-y-1/2 rounded-full bg-secondary" />
          <span
            className="absolute top-1/2 h-4 -translate-y-1/2 bg-primary"
            style={{ left: `${at(from)}%`, right: `${100 - at(to)}%` }}
          />
          {pause && (
            <span
              className="absolute top-1/2 h-4 -translate-y-1/2 border-x-2 border-card bg-secondary"
              style={{
                left: `${at(toMinutes(pause.from))}%`,
                right: `${100 - at(toMinutes(pause.to))}%`,
              }}
            />
          )}
          {(["from", "to"] as const).map((end) => (
            <button
              key={end}
              type="button"
              role="slider"
              aria-label={`${name}, ${t(end)}`}
              aria-valuemin={end === "from" ? low : from + STEP}
              aria-valuemax={end === "from" ? to - STEP : high}
              aria-valuenow={end === "from" ? from : to}
              aria-valuetext={shown(end === "from" ? from : to)}
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
              onPointerMove={(e) => drag(end, e)}
              onKeyDown={(e) => press(end, e)}
              style={{ left: `${at(end === "from" ? from : to)}%` }}
              className="absolute top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 cursor-grab touch-none place-items-center rounded-full active:cursor-grabbing"
            >
              <span className="size-8 rounded-full border-4 border-primary bg-card shadow-md" />
            </button>
          ))}
        </div>
        <div aria-hidden className="relative h-5 text-sm tabular-nums text-muted-foreground">
          {marks.map((m) => (
            <span key={m} className="absolute -translate-x-1/2" style={{ left: `${at(m)}%` }}>
              {m / 60}
            </span>
          ))}
        </div>
      </div>
      {fine && (
        <div dir="ltr" className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(10.5rem,1fr))] gap-3">
          {(["from", "to"] as const).map((end) => {
            const minutes = end === "from" ? from : to;
            return (
              <div key={end} className="rounded-2xl bg-secondary p-2 text-center">
                <span className="block text-base text-muted-foreground">{t(end)}</span>
                <span className="flex items-center justify-between gap-1">
                  {[-FINE, FINE].map((by) => (
                    <button
                      key={by}
                      type="button"
                      aria-label={`${name}, ${t(end)}, ${by > 0 ? "+" : "−"}${FINE}`}
                      onClick={() => move(end, minutes + by)}
                      className={cn(
                        "press grid size-11 shrink-0 place-items-center rounded-full bg-card",
                        by > 0 && "order-3",
                      )}
                    >
                      {by > 0 ? <Plus className="size-5" /> : <Minus className="size-5" />}
                    </button>
                  ))}
                  <span className="order-2 text-xl font-bold tabular-nums">{shown(minutes)}</span>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
