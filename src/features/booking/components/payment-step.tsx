import { ShieldAlert, CreditCard, Smartphone, Store, Wallet } from "@/components/icons";
import { CouponBox } from "@/features/booking/components/coupon-box";
import { HoldCountdown } from "@/features/booking/components/hold-countdown";
import { HoldExpired } from "@/features/booking/components/hold-expired";
import { PriceLines } from "@/features/booking/components/price-lines";
import type { BookingFlow } from "@/features/booking/use-booking-flow";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

/** Shown so clients know what is coming. None of them can be chosen until it really works. */
const LATER = [
  { key: "pay_edahabia", icon: Wallet },
  { key: "pay_phone", icon: Smartphone },
  { key: "pay_card", icon: CreditCard },
] as const;

export function PaymentStep({ flow }: { flow: BookingFlow }) {
  const { t: tc } = useTranslation("client");
  const { t: tb } = useTranslation("booking");
  const { lang } = useLocale();
  const { bookingPhase, holdSecondsLeft, business, promo, basePrice, currency } = flow;

  return (
    <section className="mt-7 animate-fade-up">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3">
        <h2 id="pay-title" className="text-h2">
          {tc("pay_title")}
        </h2>
        <HoldCountdown phase={bookingPhase} secondsLeft={holdSecondsLeft} tb={tb} />
      </div>
      <HoldExpired flow={flow} />

      <div
        role="radiogroup"
        aria-labelledby="pay-title"
        className="mt-5 divide-y overflow-hidden rounded-3xl border bg-card"
      >
        <label className="flex min-h-18 cursor-pointer items-center gap-4 bg-primary-surface px-5 py-3">
          <Store aria-hidden className="size-6 shrink-0" />
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">{tc("pay_at_salon")}</span>
            <span className="block text-sm text-muted-foreground">{tc("pay_salon_sub")}</span>
          </span>
          <input
            type="radio"
            name="payment"
            defaultChecked
            className="size-5 shrink-0 accent-primary"
          />
        </label>
        {LATER.map(({ key, icon: Icon }) => (
          <label key={key} className="flex min-h-15 items-center gap-4 px-5 py-3">
            <Icon aria-hidden className="size-6 shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 text-muted-foreground">{tc(key)}</span>
            <span className="shrink-0 rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold">
              {tc("pay_soon")}
            </span>
            <input type="radio" name="payment" disabled className="sr-only" />
          </label>
        ))}
      </div>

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
