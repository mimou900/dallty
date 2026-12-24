import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sanitizeDbError } from "@/lib/server/db-error.server";
import { ONLINE_METHODS } from "@/features/payments/online-methods";

/**
 * Which ways to pay online are switched on, by their keys being there and accepted, and which of
 * those cannot be used from here: the bank page for Edahabia and CIB only opens in Algeria.
 */
export const onlinePaymentMethods = createServerFn({ method: "GET" }).handler(async () => {
  const { isReady } = await import("@/features/payments/server/providers.server");
  const { getRequest } = await import("@tanstack/react-start/server");
  const ready = await Promise.all(ONLINE_METHODS.map(isReady));
  const country = getRequest().headers.get("x-vercel-ip-country");
  const abroad = Boolean(country) && country !== "DZ";
  return {
    on: ONLINE_METHODS.filter((method, i) => ready[i] && !(abroad && method === "edahabia_cib")),
    away: ONLINE_METHODS.filter((method, i) => ready[i] && abroad && method === "edahabia_cib"),
  };
});

const bookingInput = z.object({ bookingId: z.string().uuid() });

/** What there is to pay and whether it is paid, or null for a booking that is not theirs. */
export const bookingPayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => bookingInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
    const { paymentOf } = await import("@/features/payments/server/online-payment.server");
    await assertRateLimit(supabaseAdmin, `booking_payment:${context.userId}`, 60, 10);
    return paymentOf(supabaseAdmin, data.bookingId, context.userId);
  });

/** Online did not work: books the kept time to be paid at the salon. */
export const payAtSalonInstead = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => bookingInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
    const { assertPerson } = await import("@/features/booking/server/booking-limits.server");
    const { payAtSalon } = await import("@/features/payments/server/online-payment.server");
    assertPerson();
    await assertRateLimit(supabaseAdmin, `pay_at_salon:${context.userId}`, 15, 10);
    return payAtSalon(supabaseAdmin, data.bookingId, context.userId);
  });

/** What a card pays for a price in dinars, or null when it pays in dinars too. */
export const cardPrice = createServerFn({ method: "GET" })
  .validator((input: unknown) => z.object({ amount: z.number().positive().max(1e7) }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { inEuros } = await import("@/features/payments/server/money-settings.server");
    return inEuros(supabaseAdmin, data.amount);
  });

/** Returns the page to pay on, or null when the booking is already paid. */
export const startOnlinePayment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        bookingId: z.string().uuid(),
        method: z.enum(ONLINE_METHODS),
        lang: z.string().max(5),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
    const { startPayment } = await import("@/features/payments/server/online-payment.server");
    const { getRequest } = await import("@tanstack/react-start/server");
    await assertRateLimit(supabaseAdmin, `start_payment:${context.userId}`, 15, 10);
    const url = await startPayment(supabaseAdmin, {
      ...data,
      userId: context.userId,
      email: typeof context.claims.email === "string" ? context.claims.email : "",
      origin: new URL(getRequest().url).origin,
    });
    return { url };
  });

/**
 * How a payment ended. Open to anyone holding the bill's number, because a bank's app may send
 * the client back to a browser where they are not signed in. It tells nothing about them.
 */
export const paymentResult = createServerFn({ method: "POST" })
  .validator((input: unknown) => z.object({ bill: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
    const { settle } = await import("@/features/payments/server/online-payment.server");
    await assertRateLimit(supabaseAdmin, `payment_result:${data.bill}`, 60, 10);
    const state = await settle(supabaseAdmin, data.bill);
    const { data: bill, error } = await supabaseAdmin
      .from("payment_intents")
      .select("booking_id, expected_amount, currency, bookings(status)")
      .eq("id", data.bill)
      .single();
    if (error) throw new Error(sanitizeDbError(error));
    return {
      state,
      bookingId: bill.booking_id,
      amount: Number(bill.expected_amount),
      currency: bill.currency,
      cancelled: ["cancelled", "expired"].includes(bill.bookings?.status ?? ""),
      /** Paid, and the confirmation follows by email. */
      waiting: bill.bookings?.status === "pending",
    };
  });

/** Payments whose page was closed before coming back. Asked when the client opens their bookings. */
export const catchUpPayments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { settle } = await import("@/features/payments/server/online-payment.server");
    const { data: bills, error } = await supabaseAdmin
      .from("payment_intents")
      .select("id")
      .eq("customer_id", context.userId)
      .eq("status", "created")
      .gt("created_at", new Date(Date.now() - 3 * 86_400_000).toISOString())
      .order("created_at", { ascending: false })
      .limit(5);
    if (error) throw new Error(sanitizeDbError(error));
    const states = await Promise.all(
      (bills ?? []).map((bill) => settle(supabaseAdmin, bill.id).catch(() => "open")),
    );
    const { data: kept } = await supabaseAdmin
      .from("bookings")
      .select("id, hold_expires_at, payment_intents!inner(id), businesses(name)")
      .eq("customer_id", context.userId)
      .eq("status", "held")
      .gt("hold_expires_at", new Date().toISOString())
      .limit(1)
      .maybeSingle();
    return {
      paid: states.filter((state) => state === "paid").length,
      /** They were paying and it stopped: the phone died, or the page was closed. */
      unfinished: kept && {
        bookingId: kept.id,
        until: kept.hold_expires_at!,
        salon: kept.businesses?.name ?? "",
      },
    };
  });
