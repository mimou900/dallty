import { Hourglass } from "@/components/icons";
import type { DepositRule } from "@/features/booking/deposit";
import { depositOf } from "@/features/booking/deposit";
import { useDateFormat } from "@/hooks/use-date-format";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

const WHY = { month: "dep_why_month", today: "dep_why_today", absent: "dep_why_absent" } as const;

/** Why something is paid first, how much, what happens to it, and the other way out: waiting. */
export function DepositNote({
  rule,
  price,
  currency,
}: {
  rule: DepositRule;
  price: number;
  currency: string;
}) {
  const { t } = useTranslation("client");
  const { lang } = useLocale();
  const formatDate = useDateFormat();
  const day = formatDate(new Date(rule.until), "d MMMM");
  const now = depositOf(rule, price);
  const rest = price - now;
  const say = (amount: number) => formatMoney(amount, currency, lang);

  return (
    <div className="mt-5 rounded-3xl bg-wait p-5 text-start text-wait-foreground">
      {now > 0 ? (
        <>
          <p className="flex gap-3 text-h3">
            <Hourglass aria-hidden className="mt-0.5 size-6 shrink-0" />
            {t("dep_title", { v1: say(now) })}
          </p>
          <p className="mt-2">
            {rest > 0 && `${t("dep_rest", { v1: say(rest) })} `}
            {t(WHY[rule.reason], { v1: day })}
          </p>
          <p className="mt-2">{t("dep_kept")}</p>
          <p className="mt-2 font-semibold">{t("dep_wait", { v1: day })}</p>
        </>
      ) : (
        <p>{t("dep_no_price", { v1: day })}</p>
      )}
    </div>
  );
}
