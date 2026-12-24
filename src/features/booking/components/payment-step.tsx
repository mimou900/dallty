import { ShieldAlert } from "@/components/icons";
import { CouponBox } from "@/features/booking/components/coupon-box";
import { HoldCountdown } from "@/features/booking/components/hold-countdown";
import { HoldExpired } from "@/features/booking/components/hold-expired";
import { PriceLines } from "@/features/booking/components/price-lines";
import type { BookingFlow } from "@/features/booking/use-booking-flow";
import { PaymentOptions } from "@/features/payments/components/payment-options";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

export function PaymentStep({ flow }: { flow: BookingFlow }) {
  const { t: tc } = useTranslation("client");
  const { t: tb } = useTranslation("booking");
  const { lang } = useLocale();
  const { bookingPhase, holdSecondsLeft, business, promo, basePrice, currency } = flow;
  const { payWith, setPayWith, instant, notJoined } = flow;

  return (
    <section className="mt-7 animate-fade-up">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <h2 id="pay-title" className="text-h2">
          {tc("pay_title")}
        </h2>
        <HoldCountdown phase={bookingPhase} secondsLeft={holdSecondsLeft} tb={tb} />
      </div>
      <HoldExpired flow={flow} />

      <PaymentOptions
        labelledBy="pay-title"
        currency={currency}
        value={payWith}
        onChange={setPayWith}
        atSalon
        // The salon answers first: paying comes after its yes, from "My bookings".
        onlineLater={!instant && !notJoined}
      />

      <CouponBox flow={flow} />

      <div className="mt-5 px-1">
        <PriceLines flow={flow} />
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
    </section>
  );
}
