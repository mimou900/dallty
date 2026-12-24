import { ShieldAlert } from "@/components/icons";
import { CouponBox } from "@/features/booking/components/coupon-box";
import { DepositNote } from "@/features/booking/components/deposit-note";
import { HoldExpired } from "@/features/booking/components/hold-expired";
import { depositOf } from "@/features/booking/deposit";
import { PriceLines } from "@/features/booking/components/price-lines";
import type { BookingFlow } from "@/features/booking/use-booking-flow";
import { PaymentOptions } from "@/features/payments/components/payment-options";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

export function PaymentStep({ flow }: { flow: BookingFlow }) {
  const { t: tc } = useTranslation("client");
  const { lang } = useLocale();
  const { business, promo, basePrice, currency } = flow;
  const { payWith, setPayWith, noPrice, deposit } = flow;
  const price = promo ? promo.final : basePrice;

  return (
    <section className="mt-7 animate-fade-up">
      <h2 id="pay-title" className="text-h2">
        {tc("pay_title")}
      </h2>
      <HoldExpired flow={flow} />

      {deposit && <DepositNote rule={deposit} price={price} currency={currency} />}
      {!(deposit && noPrice) && (
        <PaymentOptions
          labelledBy="pay-title"
          currency={currency}
          amount={deposit ? depositOf(deposit, price) : price}
          value={payWith}
          onChange={setPayWith}
          atSalon={!deposit}
          noPrice={noPrice}
        />
      )}

      {!noPrice && <CouponBox flow={flow} />}

      <div className="mt-5 px-1">
        <PriceLines flow={flow} />
      </div>

      {business?.require_deposit && Number(business.deposit_percent) > 0 && (
        <p className="mt-4 flex gap-2.5 rounded-3xl bg-secondary p-5">
          <ShieldAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
          {tc("this_shop_requires_a_deposit_about", {
            v1: business.deposit_percent,
            v2: formatMoney((price * Number(business.deposit_percent)) / 100, currency, lang),
          })}
        </p>
      )}
    </section>
  );
}
