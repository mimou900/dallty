import { CalendarDays, MapPin, Store, Scissors, User, Wallet } from "@/components/icons";
import { depositOf } from "@/features/booking/deposit";
import { formatInTimezone, formatMoney } from "@/lib/countries";
import { supabase } from "@/integrations/supabase/client";
import { useTranslation } from "@/lib/i18n/hooks";
import { useLocale } from "@/lib/i18n";
import { HoldExpired } from "@/features/booking/components/hold-expired";
import { PriceLines } from "@/features/booking/components/price-lines";
import { bookingErrorMessage } from "@/features/booking/booking-errors";
import { Row } from "@/features/booking/components/summary-row";
import { PAY_LABEL } from "@/features/payments/pay-with";
import type { BookingFlow } from "@/features/booking/use-booking-flow";

export function ConfirmStep({ flow }: { flow: BookingFlow }) {
  const { t: tc } = useTranslation("client");
  const { t: tb } = useTranslation("booking");
  const { lang } = useLocale();
  const {
    bookingResult,
    bookingPhase,
    resetHold,
    setStep,
    bookingErrorCode,
    confirmBooking,
    setBookingErrorCode,
    business,
    service,
    staffMember,
    slot,
    businessTz,
    notJoined,
    activeBranch,
    payWith,
    deposit,
    promo,
    basePrice,
    currency,
  } = flow;
  const place = [activeBranch?.address ?? business?.address, business?.area]
    .filter(Boolean)
    .join(", ");

  return (
    <section className="mt-7 animate-fade-up">
      {!bookingResult ? (
        <>
          <h2 className="text-h2">{tc("confirm_your_booking")}</h2>
          <HoldExpired flow={flow} />
          {bookingPhase === "error" && (
            <div className="mt-4 space-y-3 rounded-3xl bg-destructive/10 p-5 text-center">
              <p className="text-sm font-semibold text-destructive">
                {bookingErrorMessage(bookingErrorCode ?? "", tb)}
              </p>
              <button
                type="button"
                onClick={() => confirmBooking.mutate()}
                className="press min-h-11 rounded-2xl bg-primary px-5 text-sm font-bold text-primary-foreground"
              >
                {tb("hold.try_again")}
              </button>
            </div>
          )}
          {bookingPhase === "account_blocked" && (
            <div className="mt-4 space-y-3 rounded-3xl bg-destructive/10 p-5 text-center">
              <p className="text-sm font-semibold text-destructive">
                {bookingErrorMessage("CUSTOMER_ACCOUNT_REQUIRED", tb)}
              </p>
              <button
                type="button"
                onClick={async () => {
                  await supabase.auth.signOut();
                  // The existing hold was created under the now-signed-out
                  // (privileged) identity, so it can't be confirmed as-is --
                  // release it and send the customer back to pick a fresh slot,
                  // which will correctly ask them to sign in with a real customer
                  // account this time.
                  resetHold();
                  setBookingErrorCode(null);
                  setStep(3);
                }}
                className="press min-h-11 rounded-2xl bg-primary px-5 text-sm font-bold text-primary-foreground"
              >
                {tb("hold.sign_out_continue_as_customer")}
              </button>
            </div>
          )}
          <div className="mt-5 space-y-3 rounded-3xl glass p-6">
            <Row
              icon={<Store className="size-4" />}
              label={tc("business")}
              value={business?.name ?? ""}
            />
            {place && (
              <Row icon={<MapPin className="size-4" />} label={tc("location")} value={place} />
            )}
            <Row
              icon={<Scissors className="size-4" />}
              label={tc("service")}
              value={
                !service
                  ? ""
                  : notJoined
                    ? service.name
                    : `${service.name} · ${service.duration_minutes} min`
              }
            />
            <Row
              icon={<User className="size-4" />}
              label={tc("specialist")}
              value={staffMember?.full_name ?? tc("any_professional")}
            />
            <Row
              label={tc("when")}
              value={
                slot
                  ? formatInTimezone(
                      slot,
                      businessTz,
                      {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                        hour: "2-digit",
                        minute: "2-digit",
                        hour12: false,
                      },
                      lang,
                    )
                  : ""
              }
              icon={<CalendarDays className="size-4" />}
            />
            <Row
              icon={<Wallet className="size-4" />}
              label={tc("step_payment")}
              value={payWith ? tc(PAY_LABEL[payWith]) : ""}
            />
            <div className="border-t border-border pt-4">
              <PriceLines flow={flow} />
              {deposit && (
                <p className="mt-2 flex items-center justify-between gap-4 text-lg font-semibold">
                  <span>{tc("dep_now")}</span>
                  <span>
                    {formatMoney(
                      depositOf(deposit, promo ? promo.final : basePrice),
                      currency,
                      lang,
                    )}
                  </span>
                </p>
              )}
            </div>
          </div>
        </>
      ) : null}
    </section>
  );
}
