import { couponProblemIn } from "@/features/coupons/coupon";
import type { Db } from "@/integrations/supabase/db";
import type { TablesUpdate } from "@/integrations/supabase/types";
import { sanitizeDbError } from "@/lib/server/db-error.server";
import {
  canPayOnline,
  takesCurrency,
  toMinorUnits,
  type OnlineMethod,
} from "@/features/payments/online-methods";
import { inEuros } from "@/features/payments/server/money-settings.server";
import { isRealNumber } from "@/lib/phone";
import { depositOf } from "@/features/booking/deposit";
import {
  assertCanBook,
  confirmCore,
  payingUntil,
} from "@/features/booking/server/booking-engine.server";
import { depositFor } from "@/features/booking/server/client-rules.server";
import { emitFinancialEvent } from "@/features/payments/server/financial-event.server";
import {
  computeStaffEarning,
  resolveCommissionRate,
  resolveStaffPayoutRule,
} from "@/features/payments/server/ledger.server";
import { providerFor, type PaymentProvider } from "@/features/payments/server/providers.server";
import { onlinePostings } from "@/features/payments/server/settlement";

/** Stripe closes its page after 31 minutes; before that, a second tap reopens the same page. */
export const REUSE_MINUTES = 25;
const FEE: Record<string, string> = {
  fr: "Frais de paiement",
  ar: "رسوم الدفع",
  en: "Payment fee",
};
export const feeLabel = (lang: string) => FEE[lang] ?? FEE.en;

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
  assertSameMoney(answer, {
    id: intent.id,
    amount: Number(intent.charged_amount ?? amount),
    currency: intent.charged_currency ?? intent.currency,
  });

  const { data: booking, error: bookingError } = await db
    .from("bookings")
    .select("id, business_id, staff_id, service_id, customer_id, status, businesses(owner_id)")
    .eq("id", intent.booking_id)
    .single();
  if (bookingError) throw new Error(sanitizeDbError(bookingError));
  const customerId = intent.customer_id ?? booking.customer_id;
  if (!customerId) throw new Error("PAYMENT_NOT_FOUND");

  await makeAppointment(db, booking);

  const [commissionRate, rule] = await Promise.all([
    resolveCommissionRate(db, booking.business_id),
    booking.staff_id && booking.service_id
      ? resolveStaffPayoutRule(db, booking.business_id, booking.staff_id, booking.service_id)
      : null,
  ]);

  // Counted again when another payment, or a cancellation, lands in between.
  for (let attempt = 0; attempt < 3; attempt++) {
    const paidBefore = await alreadyPaid(db, booking.id);
    const { data: now, error: nowError } = await db
      .from("bookings")
      .select("status, total_price")
      .eq("id", booking.id)
      .single();
    if (nowError) throw new Error(sanitizeDbError(nowError));
    const live = now.status !== "cancelled" && now.status !== "expired";
    const total = Number(now.total_price);
    const { data: outcome, error: settleError } = await db.rpc("settle_online_payment", {
      _intent_id: intent.id,
      _already_paid: paidBefore,
      _live: live,
      _postings: onlinePostings({
        amount,
        // Nothing is owed for an appointment that will not happen: all of it is the client's.
        total: live ? total : paidBefore,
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
      if (!live || paidBefore + amount > total + 0.005) {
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
      const { tellDallty } = await import("@/features/booking/server/salon-request.server");
      if (!live) await tellDallty(db, booking.id, "request_paid_cancelled");
      else if (!booking.businesses?.owner_id) await tellDallty(db, booking.id, "request_paid");
      const { processNotificationOutbox } =
        await import("@/features/notifications/server/notification-engine.server");
      await processNotificationOutbox(db, 10).catch((error: unknown) =>
        console.error("[payments] emails wait for the next run", error),
      );
      return "paid";
    }
  }
  throw new Error("PAYMENT_BUSY");
}

/** The company must have been paid exactly what the bill says. */
export function assertSameMoney(
  answer: { minorUnits?: number; currency?: string },
  bill: { id: string; amount: number; currency: string },
) {
  if (
    (answer.minorUnits !== undefined &&
      answer.minorUnits !== toMinorUnits(bill.amount, bill.currency)) ||
    (answer.currency !== undefined && answer.currency !== bill.currency)
  ) {
    console.error("[payments] the provider was paid something else than the bill", bill.id);
    throw new Error("PAYMENT_AMOUNT_MISMATCH");
  }
}

async function endBill(db: Db, id: string, status: "failed" | "cancelled") {
  const { error } = await db
    .from("payment_intents")
    .update({ status })
    .eq("id", id)
    .eq("status", "created");
  if (error) throw new Error(sanitizeDbError(error));
}

async function keepTimeWhilePaying(
  db: Db,
  booking: { id: string; created_at: string; hold_expires_at: string | null },
) {
  const until = payingUntil(booking.created_at).getTime();
  const now = new Date().toISOString();
  // The payment page must never outlive the time it is paying for.
  if (until < Date.now() + REUSE_MINUTES * 60_000) throw new Error("HOLD_EXPIRED");
  const { data, error } = await db
    .from("bookings")
    .update({ hold_expires_at: new Date(until).toISOString() })
    .eq("id", booking.id)
    .eq("status", "held")
    .gt("hold_expires_at", now)
    .select("id");
  if (error) throw new Error(sanitizeDbError(error));
  if (!data.length) throw new Error("HOLD_EXPIRED");
}

/**
 * The money has arrived, so the kept time becomes an appointment: confirmed, or waiting at a
 * salon that is not on Dallty itself. A hold that ran out is taken back if it is still free.
 * When it is not, nothing changes and the caller treats the payment as one to send back.
 */
async function makeAppointment(
  db: Db,
  booking: { id: string; status: string; businesses: { owner_id: string | null } | null },
) {
  const joined = Boolean(booking.businesses?.owner_id);
  const from = joined ? ["held", "expired", "pending"] : ["held", "expired"];
  if (!from.includes(booking.status)) return;
  const book = (change: Partial<TablesUpdate<"bookings">> = {}) =>
    db
      .from("bookings")
      .update({ status: joined ? "confirmed" : "pending", hold_expires_at: null, ...change })
      .eq("id", booking.id)
      .in("status", from as ("held" | "expired" | "pending")[]);
  let { error } = await book();
  if (couponProblemIn(error?.message)) {
    // Paid after the time to pay was over, and the coupon has gone to someone else since. The
    // appointment is made without it: what the discount took off is paid at the salon.
    const { data: full } = await db
      .from("bookings")
      .select("original_price")
      .eq("id", booking.id)
      .single();
    const price = Number(full?.original_price ?? 0);
    ({ error } = await book({
      promotion_id: null,
      ...(price > 0 && { total_price: price, original_price: null, discount_amount: 0 }),
    }));
  }
  if (!error) return;
  console.error("[payments] paid, but the time could not be booked", booking.id, error.message);
  await db.from("bookings").update({ status: "expired" }).eq("id", booking.id).eq("status", "held");
}

/** The bills of a booking that are not paid yet, each asked about again. */
async function openBills(db: Db, bookingId: string) {
  const { data: bills, error } = await db
    .from("payment_intents")
    .select("id, method_code, provider_reference, checkout_url, expected_amount, created_at")
    .eq("booking_id", bookingId)
    .eq("status", "created");
  if (error) throw new Error(sanitizeDbError(error));
  return Promise.all(bills.map(async (bill) => ({ bill, state: await settle(db, bill.id) })));
}

/**
 * Where a booking stands with its payment, asked from the payment companies themselves: someone
 * may have paid and then pressed Back, or lost their connection before coming back.
 */
export async function paymentOf(db: Db, bookingId: string, userId: string) {
  const mine = () =>
    db
      .from("bookings")
      .select(
        "id, status, total_price, payment_status, hold_expires_at, businesses(currency, slug, name)",
      )
      .eq("id", bookingId)
      .eq("customer_id", userId)
      .maybeSingle();
  const { data: before, error } = await mine();
  if (error) throw new Error(sanitizeDbError(error));
  if (!before) return null;
  // A company that does not answer must not hide the ways to pay: `startPayment` asks it again.
  const states = await openBills(db, bookingId).catch(() => []);
  const booking = states.some(({ state }) => state === "paid") ? (await mine()).data! : before;
  const over = booking.status === "held" && Date.parse(booking.hold_expires_at ?? "") <= Date.now();
  const total = Number(booking.total_price);
  const rule =
    booking.status === "held" && !over
      ? await depositFor(db, { id: booking.id, customer_id: userId })
      : null;
  return {
    /** Asked now, the rest at the salon: this client cancelled too often or did not come. */
    deposit: rule && { ...rule, amount: depositOf(rule, total) },
    status: over ? ("expired" as const) : booking.status,
    paid: booking.payment_status === "paid",
    partly: booking.payment_status === "partially_paid",
    total,
    currency: booking.businesses?.currency ?? "DZD",
    slug: booking.businesses?.slug ?? null,
  };
}

/**
 * The payment did not work out and the client pays at the salon after all: their kept time is
 * booked as if they had chosen that from the start, with the same coupon.
 */
export async function payAtSalon(db: Db, bookingId: string, userId: string) {
  const mine = async () => {
    const { data, error } = await db
      .from("bookings")
      .select("status, promotions(code)")
      .eq("id", bookingId)
      .eq("customer_id", userId)
      .maybeSingle();
    if (error) throw new Error(sanitizeDbError(error));
    if (!data) throw new Error("BOOKING_NOT_FOUND");
    return data;
  };
  await mine();
  const bills = await openBills(db, bookingId);
  // Looked up after asking: it may have been paid a second ago.
  const booking = await mine();
  if (booking.status === "expired") throw new Error("HOLD_EXPIRED");
  if (booking.status !== "held") return { status: booking.status };
  await assertCanBook(db, userId);
  const made = await confirmCore(db, {
    holdId: bookingId,
    couponCode: booking.promotions?.code ?? undefined,
    actorUserId: userId,
    ownerCheck: (hold) => hold.customer_id === userId,
  });
  // One that cannot be closed can still be paid: that money then counts for this appointment.
  await Promise.all(
    bills
      .filter(({ state }) => state === "open")
      .map(({ bill }) =>
        provider(bill.method_code)
          .close(bill.provider_reference!)
          .then(() => endBill(db, bill.id, "cancelled"))
          .catch(() => {}),
      ),
  );
  return { status: made.status };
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
      "id, business_id, customer_id, status, payment_status, total_price, created_at, hold_expires_at, businesses(name, currency), services(name)",
    )
    .eq("id", p.bookingId)
    .eq("customer_id", p.userId)
    .maybeSingle();
  if (error) throw new Error(sanitizeDbError(error));
  if (!booking) throw new Error("BOOKING_NOT_FOUND");
  if (booking.payment_status === "paid") return null;
  if (!canPayOnline(booking)) throw new Error("BOOKING_NOT_PAYABLE");
  const { data: person } = await db
    .from("profiles")
    .select("full_name, phone")
    .eq("id", p.userId)
    .maybeSingle();
  // The salon has to be able to call: the same rule as for booking without paying.
  if (!isRealNumber(person?.phone ?? "")) throw new Error("PHONE_REQUIRED");
  if (booking.status === "held") await keepTimeWhilePaying(db, booking);
  const currency = booking.businesses?.currency ?? "DZD";
  if (!takesCurrency(p.method, currency)) throw new Error("PAYMENT_CURRENCY");

  // Bills already made for this booking. A paid one ends here, and one still open is reopened
  // or closed, so the same appointment is never paid twice.
  const earlier = await openBills(db, booking.id);
  if (earlier.some(({ state }) => state === "paid")) return null;

  const total = Number(booking.total_price);
  const rule = booking.status === "held" ? await depositFor(db, booking) : null;
  const amount = rule
    ? depositOf(rule, total)
    : Math.round((total - (await alreadyPaid(db, booking.id))) * 100) / 100;
  if (amount <= 0) throw new Error("BOOKING_NOT_PAYABLE");
  const euros = p.method === "card" && currency === "DZD" ? await inEuros(db, amount) : null;

  for (const { bill, state } of earlier) {
    if (!bill.provider_reference) {
      // Being made right now by another tap, or left behind by a server that stopped.
      if (Date.now() - Date.parse(bill.created_at) < 60_000) throw new Error("PAYMENT_BUSY");
      await endBill(db, bill.id, "failed");
      continue;
    }
    if (state !== "open") continue;
    const fresh = Date.now() - Date.parse(bill.created_at) < REUSE_MINUTES * 60_000;
    const same = bill.method_code === p.method && Number(bill.expected_amount) === amount;
    if (fresh && same && bill.checkout_url) return bill.checkout_url;
    try {
      await provider(bill.method_code).close(bill.provider_reference);
    } catch {
      // It can still be paid, so it stays the only one. Never two pages for one appointment.
      if (bill.checkout_url) return bill.checkout_url;
      throw new Error("PAYMENT_BUSY");
    }
    await endBill(db, bill.id, "cancelled");
  }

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
      ...(rule && { is_deposit: true }),
      ...(euros && { charged_amount: euros.total, charged_currency: "EUR" }),
    })
    .select("id")
    .single();
  // The database allows one open bill per booking: a second tap at the same moment stops here.
  if (intentError?.code === "23505") throw new Error("PAYMENT_BUSY");
  if (intentError) throw new Error(sanitizeDbError(intentError));

  const bill = {
    intentId: intent.id,
    amount: euros?.total ?? amount,
    currency: euros ? "EUR" : currency,
    fee: euros ? { label: feeLabel(p.lang), amount: euros.fee } : undefined,
    record: {
      booking: booking.id,
      collected_for: booking.business_id,
      forwarded: `${amount} ${currency}`,
      ...(euros && { own_fee: `${euros.fee} EUR` }),
    },
    label: [booking.services?.name, booking.businesses?.name].filter(Boolean).join(", "),
    lang: p.lang,
    customer: {
      name: person?.full_name ?? "",
      phone: person?.phone ?? "",
      email: p.email,
    },
    returnUrl: `${p.origin}/pay?bill=${intent.id}`,
    cancelUrl: `${p.origin}/pay?booking=${booking.id}&back=true`,
    notifyUrl: `${p.origin}/auth/payment-update?bill=${intent.id}`,
  };
  const page = await company.start(bill).catch(async (failure: unknown) => {
    await endBill(db, intent.id, "failed");
    throw failure;
  });
  // Without this line the payment could never be found again, so nobody is sent there.
  const { error: saveError } = await db
    .from("payment_intents")
    .update({ provider_reference: page.reference, checkout_url: page.url })
    .eq("id", intent.id);
  if (saveError) {
    await endBill(db, intent.id, "failed");
    throw new Error(sanitizeDbError(saveError));
  }
  return page.url;
}
