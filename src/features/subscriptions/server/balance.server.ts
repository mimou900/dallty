import type { Db } from "@/integrations/supabase/db";
import { inEuros, notThereYet } from "@/features/payments/server/money-settings.server";
import type { OnlineMethod } from "@/features/payments/online-methods";
import {
  assertSameMoney,
  feeLabel,
  REUSE_MINUTES,
} from "@/features/payments/server/online-payment.server";
import { providerFor } from "@/features/payments/server/providers.server";
import { readSalonMoney } from "@/features/payments/server/salon-money.server";
import { sanitizeDbError } from "@/lib/server/db-error.server";

const fail = (error: { message: string; code?: string }): never => {
  throw new Error(notThereYet(error) ? "PLAN_PAYMENT_SOON" : sanitizeDbError(error));
};

/**
 * What a salon can pay its plan with: `credit`, put there by the owner and only for this, then
 * `ready`, what clients paid online. Null while the database does not know about it yet.
 */
export async function readBalance(db: Db, businessId: string) {
  const [money, credit] = await Promise.all([
    readSalonMoney(db, businessId),
    db.rpc("salon_credit", { _business_id: businessId }),
  ]);
  if (!money) return null;
  if (credit.error && !notThereYet(credit.error)) return fail(credit.error);
  return { ready: money.ready, credit: Number(credit.data ?? 0), canAdd: !credit.error };
}

async function close(db: Db, id: string, status: "failed" | "cancelled" | "expired") {
  const { error } = await db
    .from("balance_topups")
    .update({ status })
    .eq("id", id)
    .eq("status", "created");
  if (error) fail(error);
}

/** Asks the payment company, never the visitor, whether the money arrived. */
export async function settleTopup(
  db: Db,
  id: string,
): Promise<{ state: "paid" | "open" | "closed"; amount: number }> {
  const { data: topup, error } = await db
    .from("balance_topups")
    .select("*")
    .eq("id", id)
    .maybeSingle();
  if (error) return fail(error);
  if (!topup) throw new Error("PAYMENT_NOT_FOUND");
  const amount = Number(topup.amount);
  if (topup.status === "succeeded") return { state: "paid", amount };
  if (!topup.provider_reference) return { state: "closed", amount };
  const company = providerFor(topup.method_code as OnlineMethod);
  if (!company) throw new Error("PAYMENT_METHOD_OFF");
  const answer = await company.read(topup.provider_reference);
  if (answer.state !== "paid") {
    if (answer.state === "closed") await close(db, id, "expired");
    return { state: answer.state, amount };
  }
  assertSameMoney(answer, {
    id,
    amount: Number(topup.charged_amount ?? amount),
    currency: topup.charged_currency ?? topup.currency,
  });
  const { error: bookError } = await db.rpc("settle_balance_topup", { _topup_id: id });
  if (bookError) return fail(bookError);
  return { state: "paid", amount };
}

/** The page where the owner pays, or null when an earlier try turns out to be paid. */
export async function startTopup(
  db: Db,
  p: {
    businessId: string;
    amount: number;
    method: OnlineMethod;
    userId: string;
    email: string;
    lang: string;
    origin: string;
  },
): Promise<string | null> {
  const company = providerFor(p.method);
  if (!company) throw new Error("PAYMENT_METHOD_OFF");
  const { data: earlier, error: earlierError } = await db
    .from("balance_topups")
    .select("*")
    .eq("business_id", p.businessId)
    .eq("status", "created");
  if (earlierError) return fail(earlierError);
  for (const one of earlier) {
    const age = Date.now() - Date.parse(one.created_at);
    if (!one.provider_reference) {
      if (age < 60_000) throw new Error("PAYMENT_BUSY");
      await close(db, one.id, "failed");
      continue;
    }
    const { state } = await settleTopup(db, one.id);
    if (state === "paid") return null;
    if (state === "closed") continue;
    const same = one.method_code === p.method && Number(one.amount) === p.amount;
    if (same && age < REUSE_MINUTES * 60_000 && one.checkout_url) return one.checkout_url;
    await providerFor(one.method_code as OnlineMethod)?.close(one.provider_reference);
    await close(db, one.id, "cancelled");
  }

  const euros = p.method === "card" ? await inEuros(db, p.amount) : null;
  const { data: topup, error } = await db
    .from("balance_topups")
    .insert({
      business_id: p.businessId,
      amount: p.amount,
      method_code: p.method,
      created_by: p.userId,
      ...(euros && { charged_amount: euros.total, charged_currency: "EUR" }),
    })
    .select("id")
    .single();
  // One open payment per salon: a second tap at the same moment stops here.
  if (error?.code === "23505") throw new Error("PAYMENT_BUSY");
  if (error) return fail(error);

  try {
    const [{ data: person }, { data: salon }] = await Promise.all([
      db.from("profiles").select("full_name, phone").eq("id", p.userId).maybeSingle(),
      db.from("businesses").select("name").eq("id", p.businessId).single(),
    ]);
    const page = await company.start({
      intentId: topup.id,
      amount: euros?.total ?? p.amount,
      currency: euros ? "EUR" : "DZD",
      fee: euros ? { label: feeLabel(p.lang), amount: euros.fee } : undefined,
      record: { balance: "yes", salon: p.businessId, own_revenue: "yes" },
      label: ["Dallty", salon?.name].filter(Boolean).join(", "),
      lang: p.lang,
      customer: {
        name: person?.full_name ?? salon?.name ?? "",
        phone: person?.phone ?? "",
        email: p.email,
      },
      returnUrl: `${p.origin}/admin/billing?added=${topup.id}`,
      notifyUrl: `${p.origin}/auth/payment-update?balance=${topup.id}`,
    });
    // Without this line the payment could never be found again, so nobody is sent there.
    const { error: saveError } = await db
      .from("balance_topups")
      .update({ provider_reference: page.reference, checkout_url: page.url })
      .eq("id", topup.id);
    if (saveError) return fail(saveError);
    return page.url;
  } catch (failure) {
    await close(db, topup.id, "failed");
    throw failure;
  }
}
