import { useEffect, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, CreditCard, Loader, Wallet, type Icon } from "@/components/icons";
import { toast } from "sonner";

import { ListState, Tabs } from "@/features/desk/components/form-parts";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { money, useActiveBusiness } from "@/features/desk/queries/businesses";
import { useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import {
  cancelSubscription,
  getMySubscription,
  payForPlan,
  planPaymentResult,
  planQuote,
  reactivateSubscription,
} from "@/features/subscriptions/api/subscription.functions";
import { useCardPrice } from "@/features/payments/components/payment-options";
import type { OnlineMethod } from "@/features/payments/online-methods";
import { PAY_LABEL, useOnlineMethods } from "@/features/payments/pay-with";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/billing")({
  // Where the payment page sends the owner back.
  validateSearch: (search: Record<string, unknown>): { bill?: string } => ({
    bill: typeof search.bill === "string" ? search.bill : undefined,
  }),
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: PlanPage,
});

const STATUS_KEY = {
  trialing: "plan_trial",
  active: "plan_active",
  past_due: "plan_late",
  canceled: "plan_ended",
  expired: "plan_ended",
} as const;

type Interval = "monthly" | "yearly";

/** The salon's Dallty plan: which one, until when, paying it, and the others. */
function PlanPage() {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const queryClient = useQueryClient();
  const { businessId, isLoading } = useActiveBusiness();
  const { bill } = Route.useSearch();
  const [asking, setAsking] = useState<string | null>(null);
  const [interval, setInterval] = useState<Interval>("monthly");

  const mine = useQuery({
    queryKey: ["admin-billing", businessId],
    enabled: Boolean(businessId),
    queryFn: () => getMySubscription({ data: { businessId: businessId! } }),
  });
  const plans = useQuery({
    queryKey: ["subscription-plans-public"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("subscription_plans")
        .select("*")
        .eq("is_active", true)
        .order("sort_order");
      if (error) throw error;
      return data;
    },
  });

  const change = useMutation({
    mutationFn: async (to: "stop" | "keep") => {
      const data = { businessId: businessId! };
      if (to === "stop") await cancelSubscription({ data: { ...data, immediately: false } });
      else await reactivateSubscription({ data });
    },
    onSuccess: () => toast.success(t("saved")),
    onError: () => toast.error(t("error")),
    onSettled: () => {
      setAsking(null);
      void queryClient.invalidateQueries({ queryKey: ["admin-billing", businessId] });
    },
  });

  if (!mine.data || !plans.data)
    return (
      <ListState
        query={{
          isLoading: isLoading || mine.isLoading || plans.isLoading,
          isError: true,
          refetch: () => {
            void mine.refetch();
            void plans.refetch();
          },
        }}
        empty=""
      />
    );

  const { subscription: sub, usage } = mine.data;
  const until = sub?.status === "trialing" ? sub.trial_ends_at : sub?.current_period_end;
  const running = sub && sub.status !== "canceled" && sub.status !== "expired";

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {bill && <PaidOrNot key={bill} bill={bill} />}
      {sub && (
        <section className="rounded-3xl bg-primary-surface p-5 text-primary-surface-foreground">
          <p className="text-h2">
            {plans.data.find((p) => p.plan_key === sub.plan_key)?.name ?? sub.plan_key}
          </p>
          <p className="mt-1 text-lg">
            {t(STATUS_KEY[sub.status as keyof typeof STATUS_KEY] ?? "plan_active")}
            {until &&
              ` · ${t(sub.cancel_at_period_end ? "plan_stops" : "plan_until", { v1: show.day(until) })}`}
          </p>
          {sub.cancel_at_period_end && (
            <Button
              variant="lime"
              size="lg"
              className="mt-4 w-full"
              disabled={change.isPending}
              onClick={() => change.mutate("keep")}
            >
              {t("plan_keep")}
            </Button>
          )}
        </section>
      )}

      <Tabs
        options={[
          { value: "monthly", label: t("plan_monthly") },
          { value: "yearly", label: t("plan_yearly") },
        ]}
        value={interval}
        onChange={setInterval}
      />

      <ul className="space-y-3">
        {plans.data.map((p) => {
          const current = p.plan_key === sub?.plan_key;
          const tooSmall = p.staff_limit !== null && usage.staffCount > p.staff_limit;
          return (
            <li
              key={p.plan_key}
              className={cn("rounded-3xl border bg-card p-5", current && "border-2 border-primary")}
            >
              <div className="flex items-start justify-between gap-3">
                <h2 className="text-h3">{p.name}</h2>
                <p className="shrink-0 text-end text-xl font-semibold">
                  {money(interval === "yearly" ? p.yearly_price : p.monthly_price, p.currency)}
                  <span className="block text-base font-normal">
                    {t(interval === "yearly" ? "plan_year" : "plan_month")}
                  </span>
                </p>
              </div>
              <p className="text-lg">
                {p.staff_limit ? t("plan_people", { v1: p.staff_limit }) : t("plan_no_limit")}
              </p>
              {current && (
                <p className="mt-3 flex items-center gap-2 text-lg font-semibold text-primary">
                  <Check className="size-6" /> {t("plan_yours")}
                </p>
              )}
              {Number(p.monthly_price) <= 0 ? null : tooSmall ? (
                <p className="mt-3">{t("plan_too_small", { v1: usage.staffCount })}</p>
              ) : asking === p.plan_key ? (
                <PayPlan
                  key={interval}
                  businessId={businessId!}
                  planKey={p.plan_key}
                  interval={interval}
                  onBack={() => setAsking(null)}
                />
              ) : (
                <Button
                  variant={current ? "lime" : "outline"}
                  size="lg"
                  className="mt-3 w-full"
                  onClick={() => setAsking(p.plan_key)}
                >
                  {t(current ? "plan_renew" : "plan_choose")}
                </Button>
              )}
            </li>
          );
        })}
      </ul>

      {running &&
        !sub.cancel_at_period_end &&
        (asking === "stop" ? (
          <div className="space-y-2">
            <p className="text-center text-lg font-semibold">{t("plan_stop_q")}</p>
            <div className="grid grid-cols-2 gap-2">
              <Button variant="outline" size="lg" onClick={() => setAsking(null)}>
                {t("back")}
              </Button>
              <Button
                variant="destructive"
                size="lg"
                disabled={change.isPending}
                onClick={() => change.mutate("stop")}
              >
                {t("plan_stop_yes")}
              </Button>
            </div>
          </div>
        ) : (
          <Button
            variant="ghost"
            size="lg"
            className="w-full text-destructive"
            onClick={() => setAsking("stop")}
          >
            {t("plan_stop")}
          </Button>
        ))}
    </div>
  );
}

const WAYS: { method: OnlineMethod; icon: Icon }[] = [
  { method: "edahabia_cib", icon: Wallet },
  { method: "card", icon: CreditCard },
];

/** The price of a plan today, and the three ways to pay it. */
function PayPlan({
  businessId,
  planKey,
  interval,
  onBack,
}: {
  businessId: string;
  planKey: string;
  interval: Interval;
  onBack: () => void;
}) {
  const { t } = useTranslation("desk");
  const { t: tc } = useTranslation("client");
  const { lang } = useLocale();
  const show = useDeskDate();
  const queryClient = useQueryClient();
  const { on, away } = useOnlineMethods();
  const choice = { businessId, planKey, interval };
  const quote = useQuery({
    queryKey: ["plan-quote", choice],
    queryFn: () => planQuote({ data: choice }),
    retry: false,
    gcTime: 0,
  });
  const price = quote.data;
  const euros = useCardPrice(
    price && on.includes("card") ? price.amount : null,
    price?.currency ?? "",
  );
  const pay = useMutation({
    mutationFn: (method: OnlineMethod | "balance") =>
      payForPlan({ data: { ...choice, method, lang } }),
    onSuccess: async ({ url }) => {
      if (url) return window.location.assign(url);
      toast.success(t("plan_paid"));
      await queryClient.invalidateQueries({ queryKey: ["admin-billing", businessId] });
      onBack();
    },
    onError: () => toast.error(t("plan_unpaid")),
  });

  if (quote.isLoading) return <Loader className="mx-auto mt-4 size-7 animate-spin" />;
  if (!price) {
    const why = quote.error?.message ?? "";
    return (
      <p role="status" className="mt-3 text-lg">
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

  const enough = price.balance >= price.amount;
  const way = (
    method: OnlineMethod | "balance",
    IconFor: Icon,
    label: string,
    sub: string | null,
    off = false,
  ) => (
    <button
      key={method}
      type="button"
      disabled={off || pay.isPending || pay.isSuccess}
      onClick={() => pay.mutate(method)}
      className="press flex min-h-16 w-full items-center gap-4 rounded-2xl border bg-card px-4 py-3 text-start disabled:opacity-60"
    >
      <IconFor aria-hidden className="size-6 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-semibold">{label}</span>
        {sub && <span className="block text-muted-foreground">{sub}</span>}
      </span>
      {pay.isPending && pay.variables === method && <Loader className="size-6 animate-spin" />}
    </button>
  );

  return (
    <div className="mt-4 space-y-3 border-t pt-4">
      <p className="text-h3">{t("plan_pay", { v1: money(price.amount, price.currency) })}</p>
      <p className="text-muted-foreground">
        {t("plan_from", { v1: show.day(price.start), v2: show.day(price.end) })}
        {price.credit > 0 && (
          <span className="block">
            {t("plan_credit", { v1: money(price.credit, price.currency) })}
          </span>
        )}
      </p>
      <p className="text-lg font-semibold">{t("plan_how")}</p>
      {way(
        "balance",
        Check,
        t("plan_balance"),
        `${t("plan_balance_have", { v1: money(price.balance, price.currency) })}${enough ? "" : `. ${t("plan_balance_low")}`}`,
        !enough,
      )}
      {WAYS.filter(({ method }) => on.includes(method)).map(({ method, icon }) =>
        way(
          method,
          icon,
          tc(PAY_LABEL[method]),
          method === "card" && euros
            ? tc("pay_euro", { v1: formatMoney(euros.total, "EUR", lang) })
            : null,
        ),
      )}
      {WAYS.filter(({ method }) => away.includes(method)).map(({ method, icon }) =>
        way(method, icon, tc(PAY_LABEL[method]), tc("pay_away"), true),
      )}
      <Button variant="ghost" size="lg" className="w-full" onClick={onBack}>
        {t("back")}
      </Button>
    </div>
  );
}

/** Asked a few times: the payment company can need a moment after sending the owner back. */
function PaidOrNot({ bill }: { bill: string }) {
  const { t } = useTranslation("desk");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const tries = useRef(0);
  const result = useQuery({
    queryKey: ["plan-bill", bill],
    queryFn: async () => {
      tries.current += 1;
      return planPaymentResult({ data: { bill } });
    },
    retry: 1,
    refetchInterval: (query) =>
      query.state.data?.state === "open" && tries.current < 5 ? 2000 : false,
  });
  const state = result.data?.state;
  const waiting = result.isLoading || (state === "open" && tries.current < 5);

  useEffect(() => {
    if (state !== "paid") return;
    void queryClient.invalidateQueries({ queryKey: ["admin-billing"] });
    toast.success(t("plan_paid"));
    void navigate({ to: "/admin/billing", search: {}, replace: true });
  }, [state, queryClient, navigate, t]);

  if (state === "paid") return null;
  return (
    <p
      role="status"
      className={cn(
        "flex items-center gap-3 rounded-2xl p-4 text-lg font-semibold",
        waiting ? "bg-secondary" : "bg-wait text-wait-foreground",
      )}
    >
      {waiting && <Loader className="size-6 shrink-0 animate-spin" />}
      {t(waiting ? "plan_checking" : "plan_unpaid")}
    </p>
  );
}
