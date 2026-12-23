import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Loader } from "@/components/icons";
import { toast } from "sonner";

import { ListState } from "@/features/desk/components/form-parts";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { money, useActiveBusiness } from "@/features/desk/queries/businesses";
import { useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import {
  cancelSubscription,
  changeSubscriptionPlan,
  getMySubscription,
  reactivateSubscription,
} from "@/features/subscriptions/api/subscription.functions";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/billing")({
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

/** The salon's Dallty plan: which one, until when, and the others. */
function PlanPage() {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const queryClient = useQueryClient();
  const { businessId, isLoading } = useActiveBusiness();
  const [asking, setAsking] = useState<string | null>(null);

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

  /** A plan to move to, or what to do with the current one. */
  const change = useMutation({
    mutationFn: async (to: { plan: string } | "stop" | "keep") => {
      const data = { businessId: businessId! };
      if (to === "stop") await cancelSubscription({ data: { ...data, immediately: false } });
      else if (to === "keep") await reactivateSubscription({ data });
      else await changeSubscriptionPlan({ data: { ...data, planKey: to.plan } });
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
                  {money(p.monthly_price, p.currency)}
                  <span className="block text-base font-normal">{t("plan_month")}</span>
                </p>
              </div>
              <p className="text-lg">
                {p.staff_limit ? t("plan_people", { v1: p.staff_limit }) : t("plan_no_limit")}
              </p>
              {current ? (
                <p className="mt-3 flex items-center gap-2 text-lg font-semibold text-primary">
                  <Check className="size-6" /> {t("plan_yours")}
                </p>
              ) : tooSmall ? (
                <p className="mt-3">{t("plan_too_small", { v1: usage.staffCount })}</p>
              ) : asking === p.plan_key ? (
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button variant="outline" size="lg" onClick={() => setAsking(null)}>
                    {t("back")}
                  </Button>
                  <Button
                    variant="lime"
                    size="lg"
                    disabled={change.isPending}
                    onClick={() => change.mutate({ plan: p.plan_key })}
                  >
                    {change.isPending && <Loader className="animate-spin" />}
                    {t("plan_yes")}
                  </Button>
                </div>
              ) : (
                <Button
                  variant="outline"
                  size="lg"
                  className="mt-3 w-full"
                  onClick={() => setAsking(p.plan_key)}
                >
                  {t("plan_choose")}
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
