import type { ReactNode } from "react";

import { Check } from "@/components/icons";
import type { PlanRow } from "@/features/subscriptions/components/plan-cards";
import { lessBy, type Intro } from "@/features/subscriptions/plan-days";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

/**
 * The first months of one plan, sold as what they save. What is paid at once and what it costs
 * afterwards are part of the package, never a footnote.
 */
export function FirstMonths({
  plan,
  intro,
  freeDays,
  children,
}: {
  plan: PlanRow;
  intro: Intro;
  freeDays: number;
  /** The button. */
  children: ReactNode;
}) {
  const { t } = useTranslation("landing");
  const { t: td } = useTranslation("desk");
  const { lang } = useLocale();
  const money = (amount: number) => formatMoney(amount, plan.currency, lang);
  const usual = Number(plan.monthly_price);
  const less = lessBy(intro.price, usual);

  const facts = [
    ...(freeDays > 0 ? [t("save_free", { v1: freeDays })] : []),
    td("plan_once", { v1: money(intro.price * intro.months), v2: intro.months }),
    t("save_after", { v1: money(usual) }),
  ];

  return (
    <section className="grid gap-6 rounded-4xl bg-pink-soft p-5 sm:p-10 lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-12">
      <div>
        <h2 className="text-h1 text-balance">{t("save_title", { v1: less, v2: intro.months })}</h2>
        <ul className="mt-5 space-y-3 text-lg">
          {facts.map((fact) => (
            <li key={fact} className="flex gap-3">
              <span className="mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
                <Check aria-hidden className="size-4" weight="bold" />
              </span>
              {fact}
            </li>
          ))}
        </ul>
      </div>

      <div className="rounded-4xl bg-primary p-6 text-primary-foreground sm:p-8">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h3 className="text-h2">{(lang === "ar" && plan.name_ar) || plan.name}</h3>
            <p className="mt-1 text-lg text-white/85">
              {plan.staff_limit ? td("plan_people", { v1: plan.staff_limit }) : td("plan_no_limit")}
            </p>
          </div>
          <span
            dir="ltr"
            className="shrink-0 -rotate-3 rounded-2xl bg-pink-soft px-4 py-2 text-h1 text-foreground"
          >
            −{less} %
          </span>
        </div>
        <s className="mt-6 block text-h2 text-white/75">{money(usual)}</s>
        <p className="flex flex-wrap items-baseline gap-x-3">
          <span className="text-display">{money(intro.price)}</span>
          <span className="text-lg">{td("plan_month")}</span>
        </p>
        <p className="mb-6 mt-3 text-lg font-semibold">
          {t("save_kept", { v1: money((usual - intro.price) * intro.months) })}
        </p>
        {children}
      </div>
    </section>
  );
}
