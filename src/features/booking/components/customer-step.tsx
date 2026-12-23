import { useAuth } from "@/features/auth/use-auth";
import { useTranslation } from "@/lib/i18n/hooks";
import { PhoneField } from "@/components/shared/phone-field";
import { HoldCountdown } from "@/features/booking/components/hold-countdown";
import { bookingErrorMessage } from "@/features/booking/booking-errors";
import type { BookingFlow } from "@/features/booking/use-booking-flow";

export function CustomerStep({ flow }: { flow: BookingFlow }) {
  const { user } = useAuth();
  const { t: tc } = useTranslation("client");
  const { t: tb } = useTranslation("booking");
  const {
    bookingPhase,
    holdSecondsLeft,
    resetHold,
    setSlot,
    setStep,
    identityLoading,
    needsPhone,
    needsInlineName,
    customerDraft,
    setCustomerDraft,
    phone,
    setPhone,
  } = flow;

  return (
    <section className="mt-7 animate-fade-up">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <div>
          <h2 className="text-h2">{user ? tc("your_information") : tc("continue_to_book")}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {user ? tc("just_need_a_bit_more_to") : tc("sign_in_to_confirm_this_appointment")}
          </p>
        </div>
        <HoldCountdown phase={bookingPhase} secondsLeft={holdSecondsLeft} tb={tb} />
      </div>

      {bookingPhase === "hold_expired" && (
        <div className="mt-5 space-y-3 rounded-3xl bg-destructive/10 p-5 text-center">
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
      )}

      {bookingPhase === "hold_expired" ? null : identityLoading ? (
        <div className="mt-5 h-32 animate-pulse rounded-3xl bg-muted" />
      ) : user ? (
        (needsPhone || needsInlineName) && (
          <div className="mt-5 space-y-4 rounded-3xl glass p-6">
            {needsInlineName && (
              <div>
                <label htmlFor="customer-name" className="mb-1.5 block text-sm font-semibold">
                  {tc("full_name")}
                  <span className="text-destructive"> *</span>
                </label>
                <input
                  id="customer-name"
                  value={customerDraft.name}
                  onChange={(e) => setCustomerDraft((c) => ({ ...c, name: e.target.value }))}
                  autoComplete="name"
                  className="field"
                />
              </div>
            )}
            {needsPhone && (
              <PhoneField
                id="booking-phone"
                value={phone}
                onChange={setPhone}
                label={tc("phone_number")}
                required
              />
            )}
          </div>
        )
      ) : null}
    </section>
  );
}
