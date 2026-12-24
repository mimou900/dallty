import type { BookingFlow } from "@/features/booking/use-booking-flow";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

/** The price, with the discount spelled out when there is one. */
export function PriceLines({ flow }: { flow: BookingFlow }) {
  const { t: tc } = useTranslation("client");
  const { lang } = useLocale();
  const { promo, basePrice, currency } = flow;
  return (
    <div className="space-y-2">
      {promo && (
        <>
          <p className="flex items-center justify-between text-muted-foreground">
            <span>{tc("original_price")}</span>
            <span>{formatMoney(basePrice, currency, lang)}</span>
          </p>
          <p className="flex items-center justify-between font-semibold">
            <span>{tc("discount_2", { v1: promo.code })}</span>
            <span>-{formatMoney(promo.discount, currency, lang)}</span>
          </p>
        </>
      )}
      <p className="flex items-center justify-between gap-4">
        <span className="font-semibold text-muted-foreground">
          {promo ? tc("final_price") : tc("total")}
        </span>
        <span className="text-end text-h2">
          {basePrice === 0
            ? tc("price_on_request")
            : formatMoney(promo ? promo.final : basePrice, currency, lang)}
        </span>
      </p>
    </div>
  );
}
