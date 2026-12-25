import { useEffect, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Loader, Plus, Wallet } from "@/components/icons";
import { Questions } from "@/components/shared/questions";
import { Button } from "@/components/ui/button";
import { FullPage } from "@/components/ui/full-page";
import { ListState } from "@/features/desk/components/form-parts";
import { useDeskDate } from "@/features/desk/desk-date";
import { money, useActiveBusiness } from "@/features/desk/queries/businesses";
import { useManagedServices } from "@/features/desk/queries/services";
import { addedToBalance } from "@/features/subscriptions/api/balance.functions";
import {
  cancelSubscription,
  getMySubscription,
  planPaymentResult,
  reactivateSubscription,
} from "@/features/subscriptions/api/subscription.functions";
import { AddMoney } from "@/features/subscriptions/components/add-money";
import { PayPlan } from "@/features/subscriptions/components/pay-plan";
import {
  IntervalSwitch,
  PlanCards,
  type Interval,
  type PlanRow,
} from "@/features/subscriptions/components/plan-cards";
import { AllIncluded, WorthIt } from "@/features/subscriptions/components/plan-extras";
import {
  daysLeft,
  introOf,
  offerOf,
  roomOf,
  type OnlineBookings,
} from "@/features/subscriptions/plan-days";
import { supabase } from "@/integrations/supabase/client";
import { confirmed } from "@/lib/ask";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/billing")({
  // Where the payment page sends the owner back: a plan, or money for the balance.
  validateSearch: (search: Record<string, unknown>): { bill?: string; added?: string } => ({
    bill: typeof search.bill === "string" ? search.bill : undefined,
    added: typeof search.added === "string" ? search.added : undefined,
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

/** The salon's Dallty plan: which one, until when, its balance, and every plan side by side. */
function PlanPage() {
  const { t } = useTranslation("desk");
  const { lang } = useLocale();
  const show = useDeskDate();
  const queryClient = useQueryClient();
  const { businessId, isLoading } = useActiveBusiness();
  const { bill, added } = Route.useSearch();
  const [interval, setInterval] = useState<Interval>("monthly");
  const [paying, setPaying] = useState<PlanRow | null>(null);
  const [adding, setAdding] = useState(false);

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
  const { data: services } = useManagedServices(businessId ? [businessId] : []);

  const change = useMutation({
    mutationFn: async (to: "stop" | "keep") => {
      const data = { businessId: businessId! };
      if (to === "stop") await cancelSubscription({ data: { ...data, immediately: false } });
      else await reactivateSubscription({ data });
    },
    onSuccess: () => toast.success(t("saved")),
    onError: () => toast.error(t("error")),
    onSettled: () =>
      void queryClient.invalidateQueries({ queryKey: ["admin-billing", businessId] }),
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

  const { subscription: sub, usage, firstTime, balance, online } = mine.data;
  const running = sub && sub.status !== "canceled" && sub.status !== "expired";
  const myPlan = plans.data.find((p) => p.plan_key === sub?.plan_key);
  const paid = plans.data.filter((p) => Number(p.monthly_price) > 0);
  const fits = (p: PlanRow) => p.staff_limit === null || usage.staffCount <= p.staff_limit;
  const best = paid.find(fits) ?? null;
  const offer = firstTime ? offerOf(paid) : null;
  const prices = (services ?? [])
    .map((s) => Number(s.discount_price ?? s.price))
    .filter((price) => price > 0);

  async function stop() {
    const sure = await confirmed({
      title: t("plan_stop_q"),
      text: t("plan_stop_text"),
      yes: t("plan_stop_yes"),
      no: t("plan_keep"),
      danger: true,
    });
    if (sure) change.mutate("stop");
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      {bill && <PaidOrNot key={bill} id={bill} what="plan" />}
      {added && <PaidOrNot key={added} id={added} what="balance" />}

      <div className="grid gap-4 md:grid-cols-2">
        {sub && (
          <section className="rounded-4xl bg-primary-surface p-6 text-primary-surface-foreground">
            <p className="text-lg">{t("plan_yours")}</p>
            <p className="text-h1">
              {(lang === "ar" && myPlan?.name_ar) || myPlan?.name || sub.plan_key}
            </p>
            <DaysLeft sub={sub} />
            <p className="mt-3 text-lg">
              {t(STATUS_KEY[sub.status as keyof typeof STATUS_KEY] ?? "plan_active")}
              {sub.current_period_end &&
                ` · ${t(sub.cancel_at_period_end ? "plan_stops" : "plan_until", { v1: show.day(sub.current_period_end) })}`}
            </p>
            {online && <OnlineRoom online={online} />}
            {sub.cancel_at_period_end && (
              <Button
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
        {balance && (
          <section className="flex flex-col rounded-4xl border bg-card p-6">
            <p className="flex items-center gap-2 text-lg">
              <Wallet aria-hidden className="size-6" /> {t("bal_title")}
            </p>
            <p className="mt-1 text-stat">{money(balance.amount, "DZD")}</p>
            <p className="mb-4 mt-2 text-muted-foreground">{t("bal_sub")}</p>
            {balance.canAdd && (
              <Button
                variant="outline"
                size="lg"
                className="mt-auto w-full"
                onClick={() => setAdding(true)}
              >
                <Plus /> {t("bal_add")}
              </Button>
            )}
          </section>
        )}
      </div>

      <section className="space-y-5">
        <div className="text-center">
          <h2 className="text-h1 text-balance">
            {offer
              ? t(
                  offer.months === 1
                    ? "plan_offer_one"
                    : offer.same
                      ? "plan_offer_same"
                      : "plan_offer_title",
                  {
                    v1: offer.months,
                    v2: money(offer.price, "DZD"),
                  },
                )
              : t("plan_title")}
          </h2>
          <p className="mx-auto mt-2 max-w-xl text-pretty text-lg text-muted-foreground">
            {t(offer ? "plan_offer_sub" : "plan_title_sub")}
          </p>
        </div>
        <IntervalSwitch plans={paid} value={interval} onChange={setInterval} />
        <PlanCards
          plans={paid}
          interval={interval}
          intro={firstTime}
          best={best?.plan_key ?? null}
          bestLabel={t("plan_best")}
        >
          {(plan, isBest) => {
            if (!fits(plan))
              return <p className="text-lg">{t("plan_too_many", { v1: usage.staffCount })}</p>;
            const intro = firstTime && interval === "monthly" ? introOf(plan) : null;
            const current = plan.plan_key === sub?.plan_key;
            return (
              <Button
                variant={isBest ? "lime" : "outline"}
                size="lg"
                className="w-full text-lg"
                onClick={() => setPaying(plan)}
              >
                {intro
                  ? t("plan_start_at", { v1: money(intro.price, plan.currency) })
                  : t(current && !firstTime ? "plan_renew" : "plan_choose")}
              </Button>
            );
          }}
        </PlanCards>
      </section>

      {best && prices.length > 0 && (
        <WorthIt
          price={Number(best.monthly_price)}
          average={prices.reduce((a, b) => a + b, 0) / prices.length}
          currency={best.currency}
        />
      )}
      <AllIncluded />
      <Questions
        title={t("plan_q")}
        items={[
          [t("plan_q1"), t("plan_q1_a")],
          [t("plan_q2"), t("plan_q2_a")],
          [t("plan_q3"), t("plan_q3_a")],
        ]}
      />

      {running && !sub.cancel_at_period_end && (
        <Button
          variant="ghost"
          size="lg"
          className="w-full text-destructive"
          disabled={change.isPending}
          onClick={() => void stop()}
        >
          {t("plan_stop")}
        </Button>
      )}

      <FullPage
        open={Boolean(paying)}
        onOpenChange={(open) => !open && setPaying(null)}
        title={t("plan_pay_title")}
      >
        {paying && (
          <PayPlan
            businessId={businessId!}
            plan={paying}
            interval={interval}
            onPaid={() => setPaying(null)}
            onAdd={balance?.canAdd ? () => setAdding(true) : null}
          />
        )}
      </FullPage>
      <FullPage open={adding} onOpenChange={setAdding} title={t("bal_add")}>
        <AddMoney businessId={businessId!} onDone={() => setAdding(false)} />
      </FullPage>
    </div>
  );
}

/** How many of this month's online bookings are used, while there is a limit. */
function OnlineRoom({ online }: { online: OnlineBookings }) {
  const { t } = useTranslation("desk");
  const room = roomOf(online);
  if (!room || !online.allowed) return null;
  const part = Math.min(1, online.used / online.allowed);
  return (
    <div className="mt-4">
      <p className="font-semibold">{t("online_used", { v1: online.used, v2: online.allowed })}</p>
      <div aria-hidden className="mt-1.5 h-3 overflow-hidden rounded-full bg-card">
        <div
          className={cn("h-full rounded-full", room === "free" ? "bg-primary" : "bg-wait-strong")}
          style={{ width: `${Math.max(2, part * 100)}%` }}
        />
      </div>
      <p className="mt-2">{t("online_sub")}</p>
    </div>
  );
}

/** How far the plan is, as a bar that empties. */
function DaysLeft({
  sub,
}: {
  sub: { current_period_start: string | null; current_period_end: string | null };
}) {
  const { t } = useTranslation("desk");
  const left = daysLeft(sub);
  if (left === null || left <= 0 || !sub.current_period_start) return null;
  const whole = Date.parse(sub.current_period_end!) - Date.parse(sub.current_period_start);
  const part = Math.min(1, (left * 86_400_000) / whole);
  return (
    <div className="mt-4">
      <p className="font-semibold">{t("plan_days_left", { v1: left })}</p>
      <div aria-hidden className="mt-1.5 h-3 overflow-hidden rounded-full bg-card">
        <div
          className={cn("h-full rounded-full", left <= 3 ? "bg-wait-strong" : "bg-primary")}
          style={{ width: `${Math.max(4, part * 100)}%` }}
        />
      </div>
    </div>
  );
}

/** Asked a few times: the payment company can need a moment after sending the owner back. */
function PaidOrNot({ id, what }: { id: string; what: "plan" | "balance" }) {
  const { t } = useTranslation("desk");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const tries = useRef(0);
  const result = useQuery({
    queryKey: ["plan-bill", what, id],
    queryFn: async () => {
      tries.current += 1;
      return what === "plan"
        ? planPaymentResult({ data: { bill: id } })
        : addedToBalance({ data: { id } });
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
    toast.success(t(what === "plan" ? "plan_paid" : "bal_added"));
    void navigate({ to: "/admin/billing", search: {}, replace: true });
  }, [state, what, queryClient, navigate, t]);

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
