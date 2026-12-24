import { Check, Loader } from "@/components/icons";
import { useTranslation } from "@/lib/i18n/hooks";
import type { BookingFlow } from "@/features/booking/use-booking-flow";

export function BookingActionBar({ flow }: { flow: BookingFlow }) {
  const { t: tc } = useTranslation("client");
  const {
    step,
    setStep,
    canContinue,
    next,
    confirmBooking,
    bookingPhase,
    phoneReady,
    nameReady,
    instant,
    notJoined,
    setRefused,
  } = flow;

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 px-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
      <div className="mx-auto flex max-w-3xl items-center gap-3 rounded-3xl glass p-3">
        {step > 0 && step < 4 && (
          <button
            type="button"
            onClick={() => setStep(step - 1)}
            className="min-h-12 shrink-0 rounded-2xl glass-soft px-5 text-sm font-semibold"
          >
            {tc("back")}
          </button>
        )}
        {step < 5 ? (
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
            disabled={
              !notJoined &&
              (confirmBooking.isPending || bookingPhase !== "held" || !phoneReady || !nameReady)
            }
            onClick={() => (notJoined ? setRefused(true) : confirmBooking.mutate())}
            className="press flex min-h-12 flex-1 items-center justify-center gap-2 rounded-2xl bg-lime text-base font-bold text-lime-foreground disabled:opacity-60"
          >
            {confirmBooking.isPending ? (
              <Loader className="size-5 animate-spin" />
            ) : (
              <Check className="size-5" />
            )}
            {tc(instant ? "confirm_booking" : "send_request")}
          </button>
        )}
      </div>
    </div>
  );
}
