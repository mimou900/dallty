import type { ReactNode } from "react";

import { User } from "@/components/icons";
import { introOf, lessBy } from "@/features/subscriptions/plan-days";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

export type PlanRow = {
  plan_key: string;
  name: string;
  name_ar: string | null;
  monthly_price: number;
  yearly_price: number;
  currency: string;
  staff_limit: number | null;
  intro_price?: number | null;
  intro_months?: number | null;
  /** Online bookings a month until the first payment. */
  trial_booking_limit?: number | null;
};

export type Interval = "monthly" | "yearly";

/** Months a whole year costs less than twelve single ones. */
const freeMonths = (plan: PlanRow) =>
  Math.round(12 - Number(plan.yearly_price) / Number(plan.monthly_price));

/** Every month, or every year with what it saves. */
export function IntervalSwitch({
  plans,
  value,
  onChange,
}: {
  plans: PlanRow[];
  value: Interval;
  onChange: (value: Interval) => void;
}) {
  const { t } = useTranslation("desk");
  const free = Math.min(...plans.filter((p) => Number(p.monthly_price) > 0).map(freeMonths));
  return (
    <div className="mx-auto grid w-full max-w-sm grid-cols-2 gap-1 rounded-full bg-secondary p-1">
      {(["monthly", "yearly"] as const).map((one) => (
        <button
          key={one}
          type="button"
          aria-pressed={value === one}
          onClick={() => onChange(one)}
          className={cn(
            "min-h-13 rounded-full px-3 py-1 font-semibold leading-tight",
            value === one && "bg-primary text-primary-foreground",
          )}
        >
          {t(one === "monthly" ? "plan_monthly" : "plan_yearly")}
          {one === "yearly" && Number.isFinite(free) && free > 0 && (
            <span className="block text-sm font-medium opacity-90">
              {free === 2 ? t("plan_two_free") : t("plan_months_free", { v1: free })}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}

/** The size of a team, seen at once: one head per person. */
function Team({ limit, dark }: { limit: number | null; dark: boolean }) {
  const shown = Math.min(limit ?? 14, 14);
  return (
    <span aria-hidden className="flex flex-wrap gap-1">
      {Array.from({ length: shown }, (_, i) => (
        <span
          key={i}
          className={cn(
            "grid size-7 place-items-center rounded-full",
            dark ? "bg-white/20" : "bg-primary-surface text-primary",
          )}
        >
          <User className="size-4" weight="fill" />
        </span>
      ))}
      {limit === null && <span className="px-1 text-xl font-semibold leading-7">+</span>}
    </span>
  );
}

const FOR = { starter: "plan_solo", professional: "plan_mid", enterprise: "plan_big" } as const;

/**
 * The plans side by side. What differs is the number of people, so that is what is drawn. Prices
 * come from the database, the same ones the bill is made with.
 */
export function PlanCards({
  plans,
  interval,
  intro,
  best,
  bestLabel,
  children,
}: {
  plans: PlanRow[];
  interval: Interval;
  /** This salon can still have the first months at the small price. */
  intro: boolean;
  best: string | null;
  bestLabel: string;
  /** The button under each one. */
  children: (plan: PlanRow, isBest: boolean) => ReactNode;
}) {
  const { t } = useTranslation("desk");
  const { lang } = useLocale();
  const say = (amount: number, plan: PlanRow) => formatMoney(amount, plan.currency, lang);

  return (
    <ul className="grid items-stretch gap-4 lg:grid-cols-3">
      {plans.map((plan) => {
        const dark = plan.plan_key === best;
        const monthly = Number(plan.monthly_price);
        const yearly = Number(plan.yearly_price);
        const offer = intro && interval === "monthly" ? introOf(plan) : null;
        const usual = interval === "yearly" ? Math.round(yearly / 12) : monthly;
        const now = offer?.price ?? usual;
        const quiet = dark ? "text-white/85" : "text-muted-foreground";
        const line = plan.plan_key in FOR ? FOR[plan.plan_key as keyof typeof FOR] : null;
        return (
          <li
            key={plan.plan_key}
            className={cn(
              "flex flex-col rounded-4xl border p-6",
              dark ? "border-primary bg-primary text-primary-foreground" : "bg-card",
            )}
          >
            <div className="flex min-h-9 flex-wrap items-center justify-between gap-2">
              <h3 className="text-h2">{(lang === "ar" && plan.name_ar) || plan.name}</h3>
              {dark && (
                <span className="rounded-full bg-white px-3 py-1 font-semibold text-primary">
                  {bestLabel}
                </span>
              )}
            </div>
            {line && <p className={cn("mt-1 text-lg", quiet)}>{t(line)}</p>}

            <div className="mt-5">
              {now < monthly && (
                <p className="flex items-center gap-2 text-lg">
                  <s className={quiet}>{say(monthly, plan)}</s>
                  <span
                    dir="ltr"
                    className={cn(
                      "rounded-full px-3.5 py-1 text-xl font-bold",
                      dark ? "bg-pink-soft text-foreground" : "bg-pink-soft text-pink-foreground",
                    )}
                  >
                    −{lessBy(now, monthly)} %
                  </span>
                </p>
              )}
              <p className="flex flex-wrap items-baseline gap-x-2">
                <span className="text-stat">{say(now, plan)}</span>
                <span className={quiet}>{t("plan_month")}</span>
              </p>
              <p className={cn("mt-1", quiet)}>
                {offer
                  ? t(offer.months === 1 ? "plan_then_one" : "plan_then", {
                      v1: offer.months,
                      v2: say(monthly, plan),
                    })
                  : interval === "yearly"
                    ? t("plan_year_total", { v1: say(yearly, plan) })
                    : t("plan_per_day", { v1: say(Math.ceil(monthly / 30), plan) })}
              </p>
              {offer && offer.months > 1 && (
                <p className={quiet}>
                  {t("plan_once", { v1: say(offer.price * offer.months, plan), v2: offer.months })}
                </p>
              )}
            </div>

            <div
              className={cn("mb-6 mt-5 flex-1 space-y-2 border-t pt-5", dark && "border-white/25")}
            >
              <Team limit={plan.staff_limit} dark={dark} />
              <p className="text-lg font-semibold">
                {plan.staff_limit ? t("plan_people", { v1: plan.staff_limit }) : t("plan_no_limit")}
              </p>
              {plan.staff_limit && (
                <p className={quiet}>
                  {t("plan_per_person", { v1: say(Math.ceil(usual / plan.staff_limit), plan) })}
                </p>
              )}
            </div>
            {children(plan, dark)}
          </li>
        );
      })}
    </ul>
  );
}
