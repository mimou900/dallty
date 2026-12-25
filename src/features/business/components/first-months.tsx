import type { ReactNode } from "react";

import { Check } from "@/components/icons";
import type { PlanRow } from "@/features/subscriptions/components/plan-cards";
import { freeMonthsOf, lessBy, type Intro } from "@/features/subscriptions/plan-days";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

/**
 * The first months of one plan, one after the other: what is free, the small price, and the usual
 * price afterwards. When the first payment comes and what is limited until then are said here,
 * never in a footnote.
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
  const free = freeMonthsOf(freeDays);
  const first = intro.price * intro.months;
  // Whole free months count as what they would have cost.
  const worth = usual * ((free ?? 0) + intro.months);

  const steps = [
    ...(freeDays > 0
      ? [
          {
            when: free === 2 ? t("deal_free_two") : t("deal_free", { v1: freeDays }),
            price: t("plan_free"),
            now: true,
          },
        ]
      : []),
    {
      when: intro.months === 1 ? t("deal_next") : t("deal_nexts", { v1: intro.months }),
      price: money(first),
      now: false,
    },
    { when: t("deal_after"), price: `${money(usual)} ${td("plan_month")}`, now: false },
  ];
  const facts = [
    ...(freeDays > 0 ? [free === 2 ? t("deal_first_pay_two") : t("deal_first_pay")] : []),
    ...(plan.trial_booking_limit
      ? [t("deal_limit", { v1: plan.trial_booking_limit }), t("deal_unlimited")]
      : []),
    t("deal_stop"),
  ];

  return (
    <section className="grid gap-6 rounded-4xl bg-pink-soft p-5 sm:p-10 lg:grid-cols-[1.1fr_1fr] lg:items-center lg:gap-12">
      <div>
        <h2 className="text-h1 text-balance">
          {t(free === 2 ? "deal_title_two" : "deal_title", { v1: freeDays, v2: money(first) })}
        </h2>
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
            −{lessBy(first, worth)} %
          </span>
        </div>
        <ol className="mt-6 space-y-2">
          {steps.map((step) => (
            <li
              key={step.when}
              className={cn(
                "flex flex-wrap items-baseline justify-between gap-x-4 rounded-2xl px-4 py-3",
                step.now ? "bg-white text-foreground" : "bg-white/12",
              )}
            >
              <span className="text-lg">{step.when}</span>
              <span className="text-h2">{step.price}</span>
            </li>
          ))}
        </ol>
        <p className="mb-6 mt-4 text-lg font-semibold">
          {t("save_kept", { v1: money(worth - first) })}
        </p>
        {children}
      </div>
    </section>
  );
}
