import { useTranslation } from "@/lib/i18n/hooks";
import type { BookingFlow } from "@/features/booking/use-booking-flow";

export function BookingProgress({ flow }: { flow: BookingFlow }) {
  const { t: tc } = useTranslation("client");
  const { step, steps, setStep } = flow;

  return (
    <nav aria-label={tc("booking_steps")} className="mt-6">
      <p className="mb-2 font-semibold sm:hidden" aria-live="polite">
        {Math.min(step + 1, 5)}/5 · {steps[step]}
      </p>
      <ol className="grid grid-cols-5 gap-1.5">
        {steps.map((label, i) =>
          // Step 4 only appears if a profile lost its name or number.
          i === 4 ? null : (
            <li key={label}>
              <button
                type="button"
                disabled={i > step}
                onClick={() => setStep(i)}
                aria-current={i === step ? "step" : undefined}
                aria-label={label}
                className="flex min-h-11 w-full flex-col items-center justify-center gap-2 disabled:cursor-default sm:justify-start"
              >
                <span
                  className={`block h-1.5 w-full rounded-full transition-colors ${
                    i <= step ? "bg-primary" : "bg-border"
                  }`}
                />
                <span
                  className={`hidden text-sm sm:block ${
                    i === step ? "font-semibold" : "text-muted-foreground"
                  }`}
                >
                  {label}
                </span>
              </button>
            </li>
          ),
        )}
      </ol>
    </nav>
  );
}
