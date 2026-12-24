import { CalendarDays, ShieldAlert, Store, Scissors, User } from "@/components/icons";
import { formatMoney, formatInTimezone } from "@/lib/countries";
import { supabase } from "@/integrations/supabase/client";
import { useTranslation } from "@/lib/i18n/hooks";
import { useLocale } from "@/lib/i18n";
import { HoldCountdown } from "@/features/booking/components/hold-countdown";
import { bookingErrorMessage } from "@/features/booking/booking-errors";
import { Row } from "@/features/booking/components/summary-row";
import type { BookingFlow } from "@/features/booking/use-booking-flow";

export function ConfirmStep({ flow }: { flow: BookingFlow }) {
  const { t: tc } = useTranslation("client");
  const { t: tb } = useTranslation("booking");
  const { lang } = useLocale();
  const {
    bookingResult,
    bookingPhase,
    holdSecondsLeft,
    resetHold,
    setSlot,
    setStep,
    bookingErrorCode,
    confirmBooking,
    setBookingErrorCode,
    business,
    service,
    staffMember,
    slot,
    businessTz,
    promo,
    basePrice,
    currency,
    coupon,
    setCoupon,
    setPromo,
    setCouponError,
    applyCoupon,
    couponError,
    notJoined,
  } = flow;

  return (
    <section className="mt-7 animate-fade-up">
      {!bookingResult ? (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
            <h2 className="text-h2">{tc("confirm_your_booking")}</h2>
            <HoldCountdown phase={bookingPhase} secondsLeft={holdSecondsLeft} tb={tb} />
          </div>
          {bookingPhase === "hold_expired" && (
            <div className="mt-4 space-y-3 rounded-3xl bg-destructive/10 p-5 text-center">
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
                        month: "short",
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
            <div className="mt-4 space-y-2 border-t border-border pt-4">
              {promo && (
                <>
                  <div className="flex items-center justify-between text-sm font-semibold text-muted-foreground">
                    <span>{tc("original_price")}</span>
                    <span>{formatMoney(basePrice, currency, lang)}</span>
                  </div>
                  <div className="flex items-center justify-between text-sm font-bold text-foreground">
                    <span>{tc("discount_2", { v1: promo.code })}</span>
                    <span>-{formatMoney(promo.discount, currency, lang)}</span>
                  </div>
                </>
              )}
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-muted-foreground">
                  {promo ? tc("final_price") : tc("total")}
                </span>
                <span className="text-h2">
                  {basePrice === 0
                    ? tc("price_on_request")
                    : formatMoney(promo ? promo.final : basePrice, currency, lang)}
                </span>
              </div>
            </div>
          </div>

          {business?.require_deposit && Number(business.deposit_percent) > 0 && (
            <p className="mt-4 flex gap-2.5 rounded-3xl bg-secondary p-5">
              <ShieldAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
              {tc("this_shop_requires_a_deposit_about", {
                v1: business.deposit_percent,
                v2: formatMoney(
                  ((promo ? promo.final : basePrice) * Number(business.deposit_percent)) / 100,
                  currency,
                  lang,
                ),
              })}
            </p>
          )}

          {!notJoined && (
            <div className="mt-4 rounded-3xl glass-soft p-4">
              <label htmlFor="coupon" className="text-sm font-bold">
                {tc("coupon_code")}{" "}
                <span className="font-semibold text-muted-foreground">{tc("optional")}</span>
              </label>
              <div className="mt-2 flex gap-2">
                <input
                  id="coupon"
                  value={coupon}
                  onChange={(e) => {
                    setCoupon(e.target.value);
                    setPromo(null);
                    setCouponError(null);
                  }}
                  placeholder={tc("enter_code")}
                  autoComplete="off"
                  className="field min-w-0 flex-1 font-semibold uppercase"
                />
                <button
                  type="button"
                  disabled={!coupon.trim() || applyCoupon.isPending}
                  onClick={() => applyCoupon.mutate()}
                  className="press min-h-12 shrink-0 rounded-2xl bg-secondary px-5 text-sm font-bold disabled:opacity-50"
                >
                  {applyCoupon.isPending ? tc("checking") : promo ? tc("applied") : tc("apply")}
                </button>
              </div>
              {couponError && (
                <p className="mt-2 text-xs font-semibold text-destructive">{couponError}</p>
              )}
              {promo && (
                <p className="mt-2 text-xs font-semibold text-foreground">
                  {tc("applied_you_save", {
                    v1: promo.code,
                    v2: formatMoney(promo.discount, currency, lang),
                  })}
                </p>
              )}
            </div>
          )}
        </>
      ) : null}
    </section>
  );
}
