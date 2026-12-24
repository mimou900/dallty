import { bookingErrorMessage } from "@/features/booking/booking-errors";
import type { BookingFlow } from "@/features/booking/use-booking-flow";
import { useTranslation } from "@/lib/i18n/hooks";

/** The time was kept for a few minutes and those are over: choose one again. */
export function HoldExpired({ flow }: { flow: BookingFlow }) {
  const { t: tb } = useTranslation("booking");
  const { bookingPhase, resetHold, setSlot, setStep } = flow;
  if (bookingPhase !== "hold_expired") return null;
  return (
    <div role="alert" className="mt-4 space-y-3 rounded-3xl bg-destructive/10 p-5 text-center">
      <p className="text-sm font-semibold text-destructive">
        {bookingErrorMessage("HOLD_EXPIRED", tb)}
      </p>
      <button
        type="button"
        onClick={() => {
          resetHold();
          setSlot(null);
          setStep(3);
        }}
        className="press min-h-11 rounded-2xl bg-primary px-5 text-sm font-bold text-primary-foreground"
      >
        {tb("hold.pick_new_time")}
      </button>
    </div>
  );
}
