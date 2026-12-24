import { useEffect, useState } from "react";

import { Clock, Loader } from "@/components/icons";
import type { BookingFlow } from "@/features/booking/use-booking-flow";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

/** From here on the time is short enough to say so. */
const SHORT = 120;

/**
 * The time kept for the client, counting down at the top of the last steps. It only shows: the
 * server checks the deadline itself when the booking is confirmed, whatever this says.
 */
export function HoldCountdown({ flow }: { flow: BookingFlow }) {
  const { t } = useTranslation("booking");
  const { bookingPhase, holdSecondsLeft: left } = flow;
  const on = bookingPhase === "held" || bookingPhase === "confirming";
  // How long was given, for the bar: salons can choose more or less than ten minutes.
  const [given, setGiven] = useState(0);
  useEffect(() => setGiven((now) => (on ? Math.max(now, left) : 0)), [on, left]);
  if (bookingPhase === "holding")
    return (
      <div
        role="status"
        className="mt-3 flex min-h-14 items-center gap-3 rounded-2xl border bg-card px-4 font-semibold"
      >
        <Loader aria-hidden className="size-5 animate-spin" />
        {t("hold.taking")}
      </div>
    );
  if (!on) return null;

  const short = left <= SHORT;
  const clock = `${String(Math.floor(left / 60)).padStart(2, "0")}:${String(left % 60).padStart(2, "0")}`;
  return (
    <div
      className={cn(
        "sticky top-20 z-20 mt-3 overflow-hidden rounded-2xl border bg-card",
        short && "border-destructive",
      )}
    >
      <div className="flex items-center gap-3 px-4 py-2.5">
        <Clock aria-hidden className={cn("size-6 shrink-0", short && "text-destructive")} />
        <p className="min-w-0 flex-1 leading-snug">
          {/* Read aloud when it changes, not every second. */}
          <span role="status" className="block font-semibold">
            {t(short ? "hold.almost_over" : "hold.keeping")}
          </span>
          <span className="block text-sm text-muted-foreground max-sm:sr-only">
            {t("hold.keeping_sub")}
          </span>
        </p>
        <span
          role="timer"
          dir="ltr"
          className={cn("text-2xl font-semibold tabular-nums", short && "text-destructive")}
        >
          {clock}
        </span>
      </div>
      <div aria-hidden className="h-1 bg-muted">
        <div
          className={cn(
            "h-full transition-[width] duration-1000 ease-linear motion-reduce:transition-none",
            short ? "bg-destructive" : "bg-primary",
          )}
          style={{ width: `${given ? (left / given) * 100 : 100}%` }}
        />
      </div>
    </div>
  );
}
