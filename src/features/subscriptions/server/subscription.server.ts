import { sanitizeDbError } from "@/lib/server/db-error.server";
import type { Json } from "@/integrations/supabase/types";
import { type AnySupabase } from "@/features/subscriptions/api/subscription.functions";

/**
 * Creates the initial 'trialing' subscription for a brand-new business, reading trial length
 * from the chosen plan's own configured `trial_duration_days` instead of a hardcoded number.
 * Called from business.functions.ts's registerBusiness — kept here (not duplicated there) so
 * the plan/pricing/subscription pipeline has exactly one entry point. Returns the computed
 * trial_ends_at so the caller can keep businesses.trial_ends_at (the pre-existing UI banner's
 * data source) in sync without a second query.
 */
export async function resolvePlanTrialEndsAt(
  supabaseAdmin: AnySupabase,
  planKey: string,
): Promise<{ planKey: string; trialDurationDays: number; trialEndsAt: string }> {
  const { data: plan, error: planErr } = await supabaseAdmin
    .from("subscription_plans")
    .select("plan_key, trial_duration_days")
    .eq("plan_key", planKey)
    .eq("is_active", true)
    .maybeSingle();
  if (planErr) throw new Error(sanitizeDbError(planErr));
  if (!plan) throw new Error("INVALID_PLAN");

  const trialEndsAt = new Date(
    Date.now() + plan.trial_duration_days * 24 * 60 * 60 * 1000,
  ).toISOString();
  return { planKey: plan.plan_key, trialDurationDays: plan.trial_duration_days, trialEndsAt };
}

export async function createSubscriptionForNewBusiness(
  supabaseAdmin: AnySupabase,
  params: { businessId: string; planKey: string; trialDurationDays: number; trialEndsAt: string },
): Promise<{ subscriptionId: string; trialEndsAt: string }> {
  const plan = { plan_key: params.planKey, trial_duration_days: params.trialDurationDays };
  const trialEndsAt = params.trialEndsAt;
  const now = new Date();

  const { data: sub, error } = await supabaseAdmin
    .from("business_subscriptions")
    .insert({
      business_id: params.businessId,
      plan_key: plan.plan_key,
      status: "trialing",
      trial_ends_at: trialEndsAt,
      current_period_start: now.toISOString(),
      current_period_end: trialEndsAt,
    } as never)
    .select("id")
    .single();
  if (error) throw new Error(sanitizeDbError(error));

  await supabaseAdmin.from("subscription_events").insert([
    {
      business_id: params.businessId,
      subscription_id: sub.id,
      event_type: "created",
      to_plan_key: plan.plan_key,
      details: {},
    },
    {
      business_id: params.businessId,
      subscription_id: sub.id,
      event_type: "trial_started",
      to_plan_key: plan.plan_key,
      details: { trialDurationDays: plan.trial_duration_days, trialEndsAt },
    },
  ] as never);

  return { subscriptionId: sub.id, trialEndsAt };
}

/** Resolves a business's active plan limits/entitlements — the real, queryable enforcement source. */
export async function getBusinessEntitlements(supabaseAdmin: AnySupabase, businessId: string) {
  const { data: sub, error } = await supabaseAdmin
    .from("business_subscriptions")
    .select(
      "status, plan_key, subscription_plans(staff_limit, branch_limit, monthly_booking_limit, customer_limit, feature_entitlements, advertising_eligible)",
    )
    .eq("business_id", businessId)
    .maybeSingle();
  if (error) throw new Error(sanitizeDbError(error));
  const plan = sub?.subscription_plans as unknown as {
    staff_limit: number | null;
    branch_limit: number | null;
    monthly_booking_limit: number | null;
    customer_limit: number | null;
    feature_entitlements: Json;
    advertising_eligible: boolean;
  } | null;

  return {
    planKey: sub?.plan_key ?? null,
    status: sub?.status ?? null,
    // No subscription row (shouldn't happen for any business created after this project, but
    // pre-existing businesses predate it) -> fail safe to zero limits rather than unlimited.
    staffLimit: plan?.staff_limit ?? (sub ? null : 0),
    branchLimit: plan?.branch_limit ?? (sub ? null : 0),
    monthlyBookingLimit: plan?.monthly_booking_limit ?? (sub ? null : 0),
    customerLimit: plan?.customer_limit ?? (sub ? null : 0),
    featureEntitlements: plan?.feature_entitlements ?? {},
    advertisingEligible: plan?.advertising_eligible ?? false,
  };
}
