import type { Db } from "@/integrations/supabase/db";
import { sanitizeDbError } from "@/lib/server/db-error.server";
import { canPayOnline, takesCurrency, type OnlineMethod } from "@/features/payments/online-methods";
import { emitFinancialEvent } from "@/features/payments/server/financial-event.server";
import {
  computeStaffEarning,
  resolveCommissionRate,
  resolveStaffPayoutRule,
} from "@/features/payments/server/ledger.server";
import { providerFor, type PaymentProvider } from "@/features/payments/server/providers.server";
import { onlinePostings } from "@/features/payments/server/settlement";

/** Stripe closes its page after 31 minutes; before that, a second tap reopens the same page. */
const REUSE_MINUTES = 25;

async function alreadyPaid(db: Db, bookingId: string): Promise<number> {
  const { data, error } = await db
    .from("payments")
    .select("received_amount")
    .eq("booking_id", bookingId)
    .in("status", ["paid", "partially_paid"]);
  if (error) throw new Error(sanitizeDbError(error));
  return (data ?? []).reduce((sum, row) => sum + Number(row.received_amount), 0);
}

const provider = (code: string): PaymentProvider => {
  const found = providerFor(code as OnlineMethod);
  if (!found) throw new Error("PAYMENT_METHOD_OFF");
  return found;
};

/**
 * Asks the provider whether a bill is paid and, if so, writes it down. Safe to call at any time
 * and by anyone who knows the bill: the answer never comes from the caller.
 */
export async function settle(db: Db, intentId: string): Promise<"paid" | "open" | "closed"> {
  const { data: intent, error } = await db
    .from("payment_intents")
    .select("*")
    .eq("id", intentId)
    .maybeSingle();
  if (error) throw new Error(sanitizeDbError(error));
  if (!intent) throw new Error("PAYMENT_NOT_FOUND");
  if (intent.status === "succeeded") return "paid";
  if (!intent.provider_reference) return "closed";

  const answer = await provider(intent.method_code).read(intent.provider_reference);
  if (answer.state !== "paid") {
    if (answer.state === "closed" && intent.status === "created") {
      await db
        .from("payment_intents")
        .update({ status: "expired" })
        .eq("id", intent.id)
        .eq("status", "created");
    }
    return answer.state;
  }

  const amount = Number(intent.expected_amount);
  if (
    (answer.amount !== undefined && Math.abs(answer.amount - amount) > 0.005) ||
    (answer.currency !== undefined && answer.currency !== intent.currency)
  ) {
    console.error("[payments] the provider was paid something else than the bill", intent.id);
    throw new Error("PAYMENT_AMOUNT_MISMATCH");
  }

  const { data: booking, error: bookingError } = await db
    .from("bookings")
    .select("id, business_id, staff_id, service_id, customer_id, total_price, status")
    .eq("id", intent.booking_id)
    .single();
  if (bookingError) throw new Error(sanitizeDbError(bookingError));
  const customerId = intent.customer_id ?? booking.customer_id;
  if (!customerId) throw new Error("PAYMENT_NOT_FOUND");

  const [commissionRate, rule] = await Promise.all([
    resolveCommissionRate(db, booking.business_id),
    booking.staff_id && booking.service_id
      ? resolveStaffPayoutRule(db, booking.business_id, booking.staff_id, booking.service_id)
      : null,
  ]);

  // Counted again when another payment of the same booking lands in between.
  for (let attempt = 0; attempt < 3; attempt++) {
    const paidBefore = await alreadyPaid(db, booking.id);
    const { data: outcome, error: settleError } = await db.rpc("settle_online_payment", {
      _intent_id: intent.id,
      _already_paid: paidBefore,
      _postings: onlinePostings({
        amount,
        total: Number(booking.total_price),
        alreadyPaid: paidBefore,
        commissionRate,
        staffShare: (revenue) => computeStaffEarning(rule, revenue),
        businessId: booking.business_id,
        staffId: booking.staff_id,
        customerId,
      }).map(({ accountType, accountRef, ...line }) => ({
        ...line,
        account_type: accountType,
        account_ref: accountRef,
      })),
    });
    if (settleError) throw new Error(sanitizeDbError(settleError));
    if (outcome === "done") return "paid";
    if (outcome === "paid") {
      if (booking.status !== "confirmed" || paidBefore >= Number(booking.total_price)) {
        console.error("[payments] to refund by hand: paid twice or cancelled", intent.id);
      }
      await emitFinancialEvent(db, {
        eventType: "payment_received",
        businessId: booking.business_id,
        bookingId: booking.id,
        paymentId: null,
        actorId: customerId,
        payload: { amount, currency: intent.currency },
        dedupeKey: `payment_received:${intent.id}`,
      });
      return "paid";
    }
  }
  throw new Error("PAYMENT_BUSY");
}

/** Makes the bill and returns the provider's page, or null when it turns out to be paid. */
export async function startPayment(
  db: Db,
  p: {
    bookingId: string;
    userId: string;
    email: string;
    method: OnlineMethod;
    lang: string;
    origin: string;
  },
): Promise<string | null> {
  const company = provider(p.method);
  const { data: booking, error } = await db
    .from("bookings")
    .select(
      "id, business_id, customer_id, status, payment_status, total_price, businesses(name, currency), services(name)",
    )
    .eq("id", p.bookingId)
    .eq("customer_id", p.userId)
    .maybeSingle();
  if (error) throw new Error(sanitizeDbError(error));
  if (!booking) throw new Error("BOOKING_NOT_FOUND");
  if (booking.payment_status === "paid") return null;
  if (!canPayOnline(booking)) throw new Error("BOOKING_NOT_PAYABLE");
  const currency = booking.businesses?.currency ?? "DZD";
  if (!takesCurrency(p.method, currency)) throw new Error("PAYMENT_CURRENCY");

  // Bills already made for this booking. A paid one ends here, and one still open is reopened
  // or closed, so the same appointment is never paid twice.
  const { data: earlier, error: earlierError } = await db
    .from("payment_intents")
    .select("id, method_code, provider_reference, checkout_url, expected_amount, created_at")
    .eq("booking_id", booking.id)
    .eq("status", "created");
  if (earlierError) throw new Error(sanitizeDbError(earlierError));
  const states = await Promise.all((earlier ?? []).map((bill) => settle(db, bill.id)));
  if (states.includes("paid")) return null;

  const amount =
    Math.round((Number(booking.total_price) - (await alreadyPaid(db, booking.id))) * 100) / 100;
  if (amount <= 0) throw new Error("BOOKING_NOT_PAYABLE");

  for (const [i, bill] of (earlier ?? []).entries()) {
    if (states[i] !== "open" || !bill.provider_reference) continue;
    const fresh = Date.now() - Date.parse(bill.created_at) < REUSE_MINUTES * 60_000;
    const same = bill.method_code === p.method && Number(bill.expected_amount) === amount;
    if (fresh && same && bill.checkout_url) return bill.checkout_url;
    try {
      await provider(bill.method_code).close(bill.provider_reference);
    } catch {
      // Still open on their side: it stays "created", so a late payment on it is still seen.
      continue;
    }
    await db.from("payment_intents").update({ status: "cancelled" }).eq("id", bill.id);
  }

  const { data: person } = await db
    .from("profiles")
    .select("full_name, phone")
    .eq("id", p.userId)
    .maybeSingle();
  const { data: intent, error: intentError } = await db
    .from("payment_intents")
    .insert({
      booking_id: booking.id,
      business_id: booking.business_id,
      customer_id: p.userId,
      provider: company.code,
      method_code: p.method,
      currency,
      expected_amount: amount,
    })
    .select("id")
    .single();
  if (intentError) throw new Error(sanitizeDbError(intentError));

  const page = await company.start({
    intentId: intent.id,
    amount,
    currency,
    label: [booking.services?.name, booking.businesses?.name].filter(Boolean).join(", "),
    lang: p.lang,
    customer: {
      name: person?.full_name ?? "",
      phone: person?.phone ?? "",
      email: p.email,
    },
    returnUrl: `${p.origin}/pay?bill=${intent.id}`,
    notifyUrl: `${p.origin}/auth/payment-update?bill=${intent.id}`,
  });
  // Without this line the payment could never be found again, so nobody is sent there.
  const { error: saveError } = await db
    .from("payment_intents")
    .update({ provider_reference: page.reference, checkout_url: page.url })
    .eq("id", intent.id);
  if (saveError) throw new Error(sanitizeDbError(saveError));
  return page.url;
}
