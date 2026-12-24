import { Check, Loader } from "@/components/icons";
import { CONFIRM_STEP } from "@/features/booking/booking-steps";
import type { BookingFlow } from "@/features/booking/use-booking-flow";
import { useKeyboard } from "@/lib/use-keyboard";
import { useTranslation } from "@/lib/i18n/hooks";

export function BookingActionBar({ flow }: { flow: BookingFlow }) {
  const { t: tc } = useTranslation("client");
  const { step, canContinue, next, back, confirmBooking, bookingPhase } = flow;
  const { instant, payWith, deposit } = flow;
  // Typing a coupon: the bar would cover the field.
  if (useKeyboard() !== "closed") return null;

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex max-w-3xl items-center gap-3 rounded-3xl border bg-card p-3 shadow-float">
        {step > 0 && (
          <button
            type="button"
            onClick={back}
            disabled={confirmBooking.isPending}
            className="min-h-12 shrink-0 rounded-2xl bg-secondary px-5 font-semibold"
          >
            {tc("back")}
          </button>
        )}
        {step < CONFIRM_STEP ? (
          <button
            type="button"
            disabled={!canContinue}
            onClick={next}
            className="press min-h-12 flex-1 rounded-2xl bg-lime text-base font-bold text-lime-foreground disabled:opacity-50"
          >
            {tc("continue")}
          </button>
        ) : (
          <button
            type="button"
            disabled={confirmBooking.isPending || bookingPhase !== "held" || !canContinue}
            onClick={() => confirmBooking.mutate()}
            className="press flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-lime text-base font-bold text-lime-foreground disabled:opacity-60"
          >
            {confirmBooking.isPending || bookingPhase === "holding" ? (
              <Loader className="size-5 animate-spin" />
            ) : (
              <Check className="size-5" />
            )}
            {tc(
              deposit
                ? "pay_deposit_confirm"
                : payWith !== "salon"
                  ? "pay_confirm"
                  : instant
                    ? "confirm_booking"
                    : "send_request",
            )}
          </button>
        )}
      </div>
    </div>
  );
}
