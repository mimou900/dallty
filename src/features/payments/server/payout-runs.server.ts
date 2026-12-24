import type { Db } from "@/integrations/supabase/db";
import { sanitizeDbError } from "@/lib/server/db-error.server";
import { formatMoney } from "@/lib/countries";
import { userLang } from "@/features/notifications/email-templates/lang.server";
import { sendEmail } from "@/features/notifications/email-templates/send-email";
import { notThereYet } from "@/features/payments/server/money-settings.server";
import {
  addReceiver,
  closePage,
  payTogether,
  wasPaid,
} from "@/features/payments/server/payout-company.server";

/**
 * The weekly payment to the salons. It prepares itself: who, how much, and one page that pays
 * everyone. A person of the team opens that page and pays, because money only ever leaves
 * Dallty's account by a person's hand.
 */

const RUN =
  "id, total, status, provider_reference, checkout_url, created_at, paid_at, salon_payouts(id, amount, status, business_id, businesses(name, business_email, owner_id))";

export async function readRun(db: Db, id: string) {
  const { data, error } = await db.from("payout_runs").select(RUN).eq("id", id).maybeSingle();
  if (error) throw new Error(sanitizeDbError(error));
  if (!data) throw new Error("PAYOUT_NOT_FOUND");
  return data;
}

type Run = Awaited<ReturnType<typeof readRun>>;

async function finish(db: Db, id: string, paid: boolean): Promise<string> {
  const { data, error } = await db.rpc("finish_payout_run", { _run_id: id, _paid: paid });
  if (error) throw new Error(sanitizeDbError(error));
  return data;
}

/** The company knows an account by its own number, asked once and kept until the account changes. */
async function receiverOf(db: Db, businessId: string, salon: string): Promise<string> {
  const { data: account, error } = await db
    .from("salon_bank_accounts")
    .select("*")
    .eq("business_id", businessId)
    .single();
  if (error) throw new Error(sanitizeDbError(error));
  if (account.contact_ref) return account.contact_ref;
  const uuid = await addReceiver({
    title: salon,
    firstName: account.first_name,
    lastName: account.last_name,
    rib: account.rib,
    phone: account.phone,
    address: account.address,
  });
  await db
    .from("salon_bank_accounts")
    .update({ contact_ref: uuid })
    .eq("business_id", businessId)
    .eq("rib", account.rib);
  return uuid;
}

/** An account the company refuses must not keep every other salon waiting. */
async function openPage(db: Db, run: Run) {
  const receivers: { uuid: string; amount: number }[] = [];
  for (const payout of run.salon_payouts.filter((p) => p.status === "waiting")) {
    try {
      const uuid = await receiverOf(db, payout.business_id, payout.businesses?.name ?? "Salon");
      receivers.push({ uuid, amount: Number(payout.amount) });
    } catch (error) {
      console.error("[payouts] account refused", payout.business_id, error);
      await db.from("salon_payouts").update({ status: "cancelled" }).eq("id", payout.id);
    }
  }
  if (!receivers.length) {
    await finish(db, run.id, false);
    return;
  }
  const page = await payTogether(receivers);
  const { data: kept, error } = await db
    .from("payout_runs")
    .update({
      provider_reference: page.reference,
      checkout_url: page.url,
      total: receivers.reduce((sum, r) => sum + r.amount, 0),
    })
    .eq("id", run.id)
    .eq("status", "waiting")
    .is("provider_reference", null)
    .select("id");
  // Another call was faster, or it was not saved: only one page may ever be paid.
  if (error || !kept.length) await closePage(page.reference);
  if (error) throw new Error(sanitizeDbError(error));
}

/** This week's payment, made if it does not exist. Null when no salon is owed enough. */
export async function weeklyRun(db: Db): Promise<Run | null> {
  const { data: id, error } = await db.rpc("prepare_payout_run");
  if (notThereYet(error)) return null;
  if (error) throw new Error(sanitizeDbError(error));
  if (!id) return null;
  const run = await readRun(db, id);
  if (!run.provider_reference) {
    await openPage(db, run).catch((failure: unknown) =>
      console.error("[payouts] no payment page yet", id, failure),
    );
    return readRun(db, id);
  }
  await checkRun(db, run);
  return readRun(db, id);
}

/** Asks the company whether the page was paid, and tells the salons when it was. */
export async function checkRun(db: Db, run: Run): Promise<boolean> {
  if (run.status === "paid") return true;
  if (run.status !== "waiting" || !run.provider_reference) return false;
  if (!(await wasPaid(run.provider_reference))) return false;
  if ((await finish(db, run.id, true)) !== "paid") return false;
  for (const { id, amount, status, businesses: salon } of run.salon_payouts) {
    if (status !== "waiting" || !salon?.business_email) continue;
    const lang = salon.owner_id ? await userLang(db, salon.owner_id) : "fr";
    await sendEmail(
      salon.business_email,
      {
        key: "payout_sent",
        lang,
        vars: { amount: formatMoney(amount, "DZD", lang) },
        ctaUrl: "/admin/reports",
      },
      `payout:${id}`,
    ).catch(() => {});
  }
  return true;
}

/** Puts the money back on every salon's balance. Refused when the page was paid after all. */
export async function cancelRun(db: Db, run: Run): Promise<boolean> {
  if (run.status !== "waiting" || (await checkRun(db, run))) return false;
  if (run.provider_reference) await closePage(run.provider_reference);
  return (await finish(db, run.id, false)) === "cancelled";
}

/**
 * For the accountant: every payment by card, what was charged and what of it belongs to the salon.
 * The difference between the two is all that is Dallty's own.
 */
export async function cardPaymentsCsv(db: Db): Promise<string> {
  const { data, error } = await db
    .from("payment_intents")
    .select(
      "id, completed_at, expected_amount, currency, charged_amount, charged_currency, provider_reference, businesses(name)",
    )
    .eq("status", "succeeded")
    .eq("method_code", "card")
    .order("completed_at", { ascending: false })
    .limit(1000);
  if (error) throw new Error(sanitizeDbError(error));
  const cell = (value: unknown) => {
    const text = String(value ?? "");
    // A name starting with = or + would run as a formula in Excel.
    return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
  };
  return [
    ["Date", "Payment", "Salon", "Charged", "Currency", "Owed to the salon", "Currency"],
    ...data.map((p) => [
      p.completed_at?.slice(0, 10),
      p.provider_reference,
      p.businesses?.name,
      p.charged_amount ?? p.expected_amount,
      p.charged_currency ?? p.currency,
      p.expected_amount,
      p.currency,
    ]),
  ]
    .map((row) => row.map(cell).join(","))
    .join("\r\n");
}
