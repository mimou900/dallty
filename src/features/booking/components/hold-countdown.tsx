import { Clock } from "@/components/icons";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";

/**
 * Visible countdown of the server-issued hold's remaining time. Purely informational — the
 * server re-checks hold_expires_at itself at confirm time regardless of what this shows, so a
 * clock skew or a paused tab never lets a customer confirm past the real deadline.
 */
export function HoldCountdown({
  phase,
  secondsLeft,
  tb,
}: {
  phase:
    | "idle"
    | "holding"
    | "held"
    | "confirming"
    | "success"
    | "hold_expired"
    | "slot_unavailable"
    | "account_blocked"
    | "error";
  secondsLeft: number;
  tb: (key: NamespaceKeyMap["booking"], vars?: Record<string, string | number>) => string;
}) {
  if (phase !== "held" && phase !== "confirming") return null;
  const urgent = secondsLeft <= 60;
  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const ss = String(secondsLeft % 60).padStart(2, "0");
  return (
    <span
      className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold tabular-nums ${
        urgent ? "bg-destructive/15 text-destructive" : "glass-soft"
      }`}
      role="timer"
      aria-live="polite"
    >
      <Clock className="size-3.5" />
      {tb("hold.countdown", { mm, ss })}
    </span>
  );
}
