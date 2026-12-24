import { INFO_STEP } from "@/features/booking/booking-steps";
import type { BookingFlow } from "@/features/booking/use-booking-flow";
import { useTranslation } from "@/lib/i18n/hooks";

export function BookingProgress({ flow }: { flow: BookingFlow }) {
  const { t: tc } = useTranslation("client");
  const { step, steps, setStep, asksInfo } = flow;
  const shown = steps
    .map((label, index) => ({ label, index }))
    .filter(({ index }) => index !== INFO_STEP || asksInfo);
  const at = shown.filter(({ index }) => index <= step).length;

  return (
    <nav aria-label={tc("booking_steps")} className="mt-6">
      <p className="mb-2 font-semibold sm:hidden" aria-live="polite">
        {at}/{shown.length} · {steps[step]}
      </p>
      <ol className="flex gap-1.5">
        {shown.map(({ label, index }) => (
          <li key={label} className="min-w-0 flex-1">
            <button
              type="button"
              // Once signed in there is nothing left to do on that step.
              disabled={index > step || index === INFO_STEP}
              onClick={() => setStep(index)}
              aria-current={index === step ? "step" : undefined}
              aria-label={label}
              className="flex min-h-11 w-full flex-col items-center justify-center gap-2 disabled:cursor-default sm:justify-start"
            >
              <span
                className={`block h-1.5 w-full rounded-full transition-colors ${
                  index <= step ? "bg-primary" : "bg-border"
                }`}
              />
              <span
                className={`hidden max-w-full truncate text-sm sm:block ${
                  index === step ? "font-semibold" : "text-muted-foreground"
                }`}
              >
                {label}
              </span>
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
