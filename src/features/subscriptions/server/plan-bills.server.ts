import type { Db } from "@/integrations/supabase/db";
import { sanitizeDbError } from "@/lib/server/db-error.server";
import type { OnlineMethod } from "@/features/payments/online-methods";
import { inEuros, notThereYet } from "@/features/payments/server/money-settings.server";
import {
  assertSameMoney,
  feeLabel,
  REUSE_MINUTES,
} from "@/features/payments/server/online-payment.server";
import { providerFor } from "@/features/payments/server/providers.server";
import { introOf, planIsOver, quotePlan, type PlanState } from "@/features/subscriptions/plan-days";
import { rewardReferrals } from "@/features/subscriptions/server/referral-rewards.server";

export type PlanMethod = OnlineMethod | "balance";

const fail = (error: { message: string; code?: string }): never => {
  throw new Error(notThereYet(error) ? "PLAN_PAYMENT_SOON" : sanitizeDbError(error));
};

export async function readPlanState(db: Db, businessId: string): Promise<PlanState | null> {
  const { data, error } = await db
    .from("business_subscriptions")
    .select(
      "plan_key, status, current_period_start, current_period_end, cancel_at_period_end, subscription_plans(monthly_price, grace_period_days)",
    )
    .eq("business_id", businessId)
    .maybeSingle();
  if (error) return fail(error);
  if (!data) return null;
  const { subscription_plans: plan, ...sub } = data;
  return { ...sub, plan };
}

/** A salon that did not pay takes no new bookings. If we cannot tell, it does. */
export async function salonPlanIsOver(db: Db, businessId: string): Promise<boolean> {
  const sub = await readPlanState(db, businessId).catch(() => null);
  return sub ? planIsOver(sub) : false;
}

/** What each way of paying a plan costs today. */
export async function quoteFor(
  db: Db,
  p: { businessId: string; planKey: string; interval: "monthly" | "yearly" },
) {
  const [sub, plan, paid, team] = await Promise.all([
    readPlanState(db, p.businessId),
    db
      .from("subscription_plans")
      // Everything: the offer is not in the database yet everywhere.
      .select("*")
      .eq("plan_key", p.planKey)
      .eq("is_active", true)
      .maybeSingle(),
    db
      .from("subscription_payments")
      .select("amount, period_start, period_end")
      .eq("business_id", p.businessId)
      .order("period_end", { ascending: false })
      .limit(1)
      .maybeSingle(),
    db
      .from("staff")
      .select("id", { count: "exact", head: true })
      .eq("business_id", p.businessId)
      .eq("is_active", true),
  ]);
  if (plan.error) return fail(plan.error);
  if (paid.error) return fail(paid.error);
  if (!sub) throw new Error("NO_SUBSCRIPTION");
  if (!plan.data) throw new Error("INVALID_PLAN");
  if (plan.data.staff_limit !== null && (team.count ?? 0) > plan.data.staff_limit)
    throw new Error("PLAN_TOO_SMALL");
  const quote = quotePlan(
    sub,
    plan.data,
    p.interval,
    paid.data && { ...paid.data, amount: Number(paid.data.amount) },
    new Date(),
    introOf(plan.data),
  );
  if (!quote) throw new Error("PLAN_LATER");
  if (quote.amount <= 0) throw new Error("INVALID_PLAN");
  return { ...quote, currency: plan.data.currency };
}

async function closeBill(db: Db, id: string, status: "failed" | "cancelled" | "expired") {
  const { error } = await db
    .from("plan_bills")
    .update({ status })
    .eq("id", id)
    .eq("status", "created");
  if (error) fail(error);
}

/** Writes a paid bill down, once. Also used for one paid after it was closed here. */
async function book(db: Db, billId: string): Promise<"paid" | "short" | "closed"> {
  const { data: outcome, error } = await db.rpc("settle_plan_bill", { _bill_id: billId });
  if (error) return fail(error);
  if (outcome === "paid") await rewardReferrals(db, billId);
  if (outcome === "paid" || outcome === "done") return "paid";
  return outcome === "short" ? "short" : "closed";
}

/** Asks the payment company, never the visitor, whether a plan was paid. */
export async function settlePlanBill(
  db: Db,
  billId: string,
): Promise<{ state: "paid" | "open" | "closed"; businessId: string }> {
  const { data: bill, error } = await db
    .from("plan_bills")
    .select("*")
    .eq("id", billId)
    .maybeSingle();
  if (error) return fail(error);
  if (!bill) throw new Error("PAYMENT_NOT_FOUND");
  const businessId = bill.business_id;
  if (bill.status === "succeeded") return { state: "paid", businessId };
  if (!bill.provider_reference || bill.method_code === "balance")
    return { state: "closed", businessId };
  const company = providerFor(bill.method_code as OnlineMethod);
  if (!company) throw new Error("PAYMENT_METHOD_OFF");
  const answer = await company.read(bill.provider_reference);
  if (answer.state !== "paid") {
    if (answer.state === "closed") await closeBill(db, bill.id, "expired");
    return { state: answer.state, businessId };
  }
  assertSameMoney(answer, {
    id: bill.id,
    amount: Number(bill.charged_amount ?? bill.amount),
    currency: bill.charged_currency ?? bill.currency,
  });
  return { state: (await book(db, bill.id)) === "paid" ? "paid" : "closed", businessId };
}

/** The page to pay on, or null when the plan is already paid: from the balance, or just now. */
export async function payPlan(
  db: Db,
  p: {
    businessId: string;
    planKey: string;
    interval: "monthly" | "yearly";
    method: PlanMethod;
    userId: string;
    email: string;
    lang: string;
    origin: string;
  },
): Promise<string | null> {
  // An earlier try: paid in the meantime, or closed so that only one page can ever be paid.
  const { data: earlier, error: earlierError } = await db
    .from("plan_bills")
    .select("*")
    .eq("business_id", p.businessId)
    .eq("status", "created");
  if (earlierError) return fail(earlierError);
  for (const bill of earlier) {
    if (!bill.provider_reference) {
      if (Date.now() - Date.parse(bill.created_at) < 60_000) throw new Error("PAYMENT_BUSY");
      await closeBill(db, bill.id, "failed");
      continue;
    }
    const { state } = await settlePlanBill(db, bill.id);
    if (state === "paid") return null;
    if (state === "closed") continue;
    const fresh = Date.now() - Date.parse(bill.created_at) < REUSE_MINUTES * 60_000;
    const same =
      bill.method_code === p.method &&
      bill.plan_key === p.planKey &&
      bill.billing_interval === p.interval;
    if (fresh && same && bill.checkout_url) return bill.checkout_url;
    await providerFor(bill.method_code as OnlineMethod)?.close(bill.provider_reference);
    await closeBill(db, bill.id, "cancelled");
  }

  const quote = await quoteFor(db, p);
  const company = p.method === "balance" ? null : providerFor(p.method);
  if (p.method !== "balance" && !company) throw new Error("PAYMENT_METHOD_OFF");
  const euros =
    p.method === "card" && quote.currency === "DZD" ? await inEuros(db, quote.amount) : null;

  const { data: bill, error } = await db
    .from("plan_bills")
    .insert({
      business_id: p.businessId,
      plan_key: p.planKey,
      billing_interval: p.interval,
      amount: quote.amount,
      currency: quote.currency,
      period_start: quote.start,
      period_end: quote.end,
      method_code: p.method,
      created_by: p.userId,
      ...(quote.intro && { intro: true }),
      ...(euros && { charged_amount: euros.total, charged_currency: "EUR" }),
    })
    .select("id")
    .single();
  if (error?.code === "23505") throw new Error("PAYMENT_BUSY");
  if (error) return fail(error);

  if (!company) {
    const outcome = await book(db, bill.id);
    if (outcome === "paid") return null;
    await closeBill(db, bill.id, "failed");
    throw new Error(outcome === "short" ? "BALANCE_TOO_LOW" : "PAYMENT_BUSY");
  }

  try {
    const [{ data: person }, { data: salon }] = await Promise.all([
      db.from("profiles").select("full_name, phone").eq("id", p.userId).maybeSingle(),
      db.from("businesses").select("name").eq("id", p.businessId).single(),
    ]);
    const page = await company.start({
      intentId: bill.id,
      amount: euros?.total ?? quote.amount,
      currency: euros ? "EUR" : quote.currency,
      fee: euros ? { label: feeLabel(p.lang), amount: euros.fee } : undefined,
      record: { plan: p.planKey, salon: p.businessId, own_revenue: "yes" },
      label: ["Dallty", salon?.name].filter(Boolean).join(", "),
      lang: p.lang,
      customer: {
        name: person?.full_name ?? salon?.name ?? "",
        phone: person?.phone ?? "",
        email: p.email,
      },
      returnUrl: `${p.origin}/admin/billing?bill=${bill.id}`,
      notifyUrl: `${p.origin}/auth/payment-update?plan=${bill.id}`,
    });
    const { error: saveError } = await db
      .from("plan_bills")
      .update({ provider_reference: page.reference, checkout_url: page.url })
      .eq("id", bill.id);
    if (saveError) return fail(saveError);
    return page.url;
  } catch (failure) {
    await closeBill(db, bill.id, "failed");
    throw failure;
  }
}
