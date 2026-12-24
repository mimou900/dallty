import {
  Bell,
  CalendarDays,
  ChartBar,
  CreditCard,
  Globe,
  Store,
  Tag,
  Users,
} from "@/components/icons";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

const INCLUDED = [
  [Globe, "plan_in_online"],
  [CalendarDays, "plan_in_calendar"],
  [CreditCard, "plan_in_pay"],
  [Users, "plan_in_clients"],
  [ChartBar, "plan_in_money"],
  [Store, "plan_in_page"],
  [Tag, "plan_in_coupons"],
  [Bell, "plan_in_alerts"],
] as const;

/** The same tools in every plan, so nobody looks for a hidden difference. */
export function AllIncluded() {
  const { t } = useTranslation("desk");
  return (
    <section className="rounded-4xl bg-secondary p-6">
      <h2 className="text-h2">{t("plan_all_in")}</h2>
      <ul className="mt-4 grid gap-x-6 gap-y-3 sm:grid-cols-2 lg:grid-cols-4">
        {INCLUDED.map(([Icon, label]) => (
          <li key={label} className="flex items-center gap-3 text-lg leading-snug">
            <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-card text-primary">
              <Icon aria-hidden className="size-6" weight="duotone" />
            </span>
            {t(label)}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What a month costs, counted in the salon's own appointments. */
export function WorthIt({
  price,
  average,
  currency,
}: {
  price: number;
  /** The usual price of a service here. */
  average: number;
  currency: string;
}) {
  const { t } = useTranslation("desk");
  const { lang } = useLocale();
  const needed = Math.ceil(price / average);
  // More than this and the drawing says nothing anymore.
  if (!Number.isFinite(needed) || needed > 15) return null;
  return (
    <section className="grid items-center gap-6 rounded-4xl border bg-card p-6 sm:grid-cols-2">
      <div>
        <h2 className="text-h2 text-balance">
          {needed === 1 ? t("plan_worth_one") : t("plan_worth", { v1: needed })}
        </h2>
        <p className="mt-2 text-lg text-muted-foreground">
          {t("plan_worth_sub", { v1: formatMoney(Math.round(average), currency, lang) })}
        </p>
      </div>
      <div aria-hidden className="grid grid-cols-10 gap-1.5">
        {Array.from({ length: 30 }, (_, i) => (
          <span
            key={i}
            className={cn("aspect-square rounded-lg", i < needed ? "bg-primary" : "bg-secondary")}
          />
        ))}
      </div>
    </section>
  );
}
