import { useQuery } from "@tanstack/react-query";

import { myBookingRules } from "@/features/booking/api/booking-engine.functions";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

export function useBookingRules(bookingId: string) {
  return useQuery({
    queryKey: ["booking-rules", bookingId],
    queryFn: () => myBookingRules({ data: { bookingId } }),
    gcTime: 0,
  });
}

/** What cancelling or moving costs, before it is done. Quiet the first time in a month. */
export function RulesNote({
  bookingId,
  cancelling = false,
}: {
  bookingId: string;
  cancelling?: boolean;
}) {
  const { t } = useTranslation("client");
  const { lang } = useLocale();
  const { data } = useBookingRules(bookingId);
  if (!data) return null;
  const lost = cancelling && data.deposit;
  const counted = data.allowed !== null && data.changes > 0;
  if (!lost && !counted) return null;
  return (
    <div className="mt-4 space-y-2 rounded-2xl bg-wait p-4 text-wait-foreground">
      {lost && (
        <p className="font-semibold">
          {t("rules_deposit_lost", { v1: formatMoney(lost.amount, lost.currency, lang) })}
        </p>
      )}
      {counted && <p>{t("rules_left", { v1: data.changes, v2: data.allowed! })}</p>}
    </div>
  );
}
