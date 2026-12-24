import type { Db } from "@/integrations/supabase/db";

/**
 * A salon's first payment ever pays whoever brought it: an affiliate, another salon, or both.
 * Never throws, because the salon's own payment is already written down.
 */
export async function rewardReferrals(db: Db, billId: string) {
  try {
    const { data: bill } = await db
      .from("plan_bills")
      .select("business_id, amount, currency, created_by")
      .eq("id", billId)
      .single();
    if (!bill) return;
    const { count } = await db
      .from("subscription_payments")
      .select("id", { count: "exact", head: true })
      .eq("business_id", bill.business_id);
    if (count !== 1) return;
    await rewardFirstPayment(db, {
      businessId: bill.business_id,
      amount: Number(bill.amount),
      currency: bill.currency,
      actorId: bill.created_by,
    });
  } catch (error) {
    console.error("[plan] referral reward to give by hand", billId, error);
  }
}

export async function rewardFirstPayment(
  db: Db,
  p: { businessId: string; amount: number; currency: string; actorId: string },
) {
  const fired = { affiliateFired: false, businessReferralFired: false };
  const [{ data: affiliate }, { data: salon }] = await Promise.all([
    db
      .from("affiliate_referrals")
      .select("id")
      .eq("referred_business_id", p.businessId)
      .eq("status", "pending")
      .maybeSingle(),
    db
      .from("business_referrals")
      .select("id")
      .eq("referred_business_id", p.businessId)
      .eq("status", "pending")
      .maybeSingle(),
  ]);

  if (affiliate) {
    const { activateAffiliateReferralCore } =
      await import("@/features/subscriptions/server/affiliate.server");
    await activateAffiliateReferralCore(db, {
      referralId: affiliate.id,
      subscriptionAmount: p.amount,
      currency: p.currency,
      actorId: p.actorId,
    });
    fired.affiliateFired = true;
  }

  if (salon) {
    const { data: settings } = await db
      .from("subscription_settings")
      .select("business_referral_reward_percent")
      .eq("id", true)
      .single();
    const percent = Number(settings?.business_referral_reward_percent ?? 10);
    const rewardAmount = Math.round(p.amount * percent) / 100;
    if (rewardAmount > 0) {
      const { activateBusinessReferralCore } =
        await import("@/features/subscriptions/server/business-referral.server");
      await activateBusinessReferralCore(db, {
        referralId: salon.id,
        rewardAmount,
        currency: p.currency,
        actorId: p.actorId,
      });
      fired.businessReferralFired = true;
    }
  }
  return fired;
}
