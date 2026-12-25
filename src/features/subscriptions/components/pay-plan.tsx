import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Loader, Wallet } from "@/components/icons";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { Problem } from "@/features/desk/components/form-parts";
import { useDeskDate } from "@/features/desk/desk-date";
import { money } from "@/features/desk/queries/businesses";
import type { OnlineMethod } from "@/features/payments/online-methods";
import { payForPlan, planQuote } from "@/features/subscriptions/api/subscription.functions";
import { OnlineWays, Way } from "@/features/subscriptions/components/pay-ways";
import type { Interval, PlanRow } from "@/features/subscriptions/components/plan-cards";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

/** The price of a plan today, the days it pays for, and the ways to pay it. */
export function PayPlan({
  businessId,
  plan,
  interval,
  onPaid,
  onAdd,
}: {
  businessId: string;
  plan: PlanRow;
  interval: Interval;
  onPaid: () => void;
  /** Goes to adding money, or null while that is not possible. */
  onAdd: (() => void) | null;
}) {
  const { t } = useTranslation("desk");
  const { lang } = useLocale();
  const show = useDeskDate();
  const queryClient = useQueryClient();
  const [chosen, setChosen] = useState<OnlineMethod | "balance" | null>(null);
  const [asked, setAsked] = useState(false);
  const choice = { businessId, planKey: plan.plan_key, interval };
  const quote = useQuery({
    queryKey: ["plan-quote", choice],
    queryFn: () => planQuote({ data: choice }),
    retry: false,
    gcTime: 0,
  });
  const price = quote.data;
  const pay = useMutation({
    mutationFn: (method: OnlineMethod | "balance") =>
      payForPlan({ data: { ...choice, method, lang } }),
    onSuccess: async ({ url }) => {
      if (url) return window.location.assign(url);
      toast.success(t("plan_paid"));
      await queryClient.invalidateQueries({ queryKey: ["admin-billing", businessId] });
      onPaid();
    },
    onError: () => toast.error(t("plan_unpaid")),
  });

  if (quote.isLoading) return <Loader className="mx-auto mt-10 size-8 animate-spin" />;
  if (!price) {
    const why = quote.error?.message ?? "";
    return (
      <p role="status" className="mt-6 rounded-2xl bg-secondary p-5 text-lg">
        {t(
          why.includes("PLAN_LATER")
            ? "plan_wait"
            : why.includes("PLAN_PAYMENT_SOON")
              ? "plan_soon"
              : "load_error",
        )}
      </p>
    );
  }

  const say = (amount: number) => money(amount, price.currency);
  const missing = price.amount - price.balance;
  // Whoever has the money already is not sent to a payment page.
  const method = chosen ?? (missing <= 0 ? "balance" : null);

  return (
    <>
      <div className="space-y-6 pb-6">
        <section className="rounded-3xl bg-primary-surface p-5">
          <p className="text-lg">{t("plan_today")}</p>
          <p className="text-stat">{say(price.amount)}</p>
          <p className="mt-2 text-lg font-semibold">
            {t("plan_from", { v1: show.day(price.start), v2: show.day(price.end) })}
          </p>
          {price.intro && (
            <p className="mt-2 text-lg">
              {t(price.intro.months === 1 ? "plan_intro_one" : "plan_intro_line", {
                v1: price.intro.months,
                v2: say(price.intro.price),
                v3: say(Number(plan.monthly_price)),
              })}
            </p>
          )}
          {price.credit > 0 && (
            <p className="mt-2 text-lg">{t("plan_credit", { v1: say(price.credit) })}</p>
          )}
        </section>

        <section role="radiogroup" aria-label={t("plan_how")} className="space-y-2">
          <h2 className="mb-3 text-h3">{t("plan_how")}</h2>
          <Way
            icon={Wallet}
            label={t("plan_balance")}
            sub={
              missing > 0
                ? t(onAdd ? "bal_missing" : "plan_balance_have", {
                    v1: say(onAdd ? missing : price.balance),
                  })
                : t("plan_balance_have", { v1: say(price.balance) })
            }
            on={method === "balance"}
            off={missing > 0 && !onAdd}
            onClick={() => (missing > 0 ? onAdd?.() : setChosen("balance"))}
          />
          <OnlineWays
            amount={price.amount}
            currency={price.currency}
            value={method}
            onChange={setChosen}
          />
        </section>
      </div>
      <ActionBar>
        <Problem message={asked && !method ? "bal_choose_way" : null} />
        <Button
          variant="lime"
          size="lg"
          className="w-full text-lg"
          disabled={pay.isPending || pay.isSuccess}
          onClick={() => (method ? pay.mutate(method) : setAsked(true))}
        >
          {(pay.isPending || pay.isSuccess) && <Loader className="animate-spin" />}
          {t("plan_pay", { v1: say(price.amount) })}
        </Button>
      </ActionBar>
    </>
  );
}
