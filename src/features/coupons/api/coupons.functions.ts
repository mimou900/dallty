import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { cleanCode } from "@/features/coupons/coupon";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sanitizeDbError } from "@/lib/server/db-error.server";

/** More than any salon needs, few enough that a script cannot fill the table. */
const MOST_PER_SALON = 100;

const salonInput = z.object({ businessId: z.string().uuid() });

/** The salon's coupons. A professional gets only their own. */
export const listCoupons = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => salonInput.parse(input))
  .handler(async ({ data, context }) => {
    const { couponSeat } = await import("@/features/coupons/server/coupons.server");
    const { notThereYet } = await import("@/features/payments/server/money-settings.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const seat = await couponSeat(context, data.businessId);

    let query = supabaseAdmin
      .from("promotions")
      .select(
        "id, code, discount_type, discount_value, min_amount, max_uses, ends_at, is_active, staff_id, staff(full_name)",
      )
      .eq("business_id", data.businessId);
    if (seat.staffId) query = query.eq("staff_id", seat.staffId);
    const [coupons, uses] = await Promise.all([
      query.order("created_at", { ascending: false }),
      supabaseAdmin.rpc("coupon_uses", { _business_id: data.businessId }),
    ]);
    // Until the database knows the new rules, codes could be used without limit: none are made.
    if (notThereYet(coupons.error) || notThereYet(uses.error)) return { ready: false, coupons: [] };
    if (coupons.error) throw new Error(sanitizeDbError(coupons.error));
    if (uses.error) throw new Error(sanitizeDbError(uses.error));
    const used = new Map(uses.data.map((row) => [row.promotion_id, Number(row.uses)]));
    return {
      ready: true,
      coupons: coupons.data.map((c) => ({
        id: c.id,
        code: c.code,
        type: c.discount_type === "fixed" ? ("fixed" as const) : ("percent" as const),
        value: Number(c.discount_value),
        minAmount: Number(c.min_amount),
        maxUses: c.max_uses,
        endsAt: c.ends_at,
        isActive: c.is_active,
        staffName: c.staff?.full_name ?? null,
        uses: used.get(c.id) ?? 0,
      })),
    };
  });

export type Coupon = Awaited<ReturnType<typeof listCoupons>>["coupons"][number];

const saveInput = salonInput
  .extend({
    id: z.string().uuid().optional(),
    code: z.string().transform(cleanCode).pipe(z.string().min(3)),
    type: z.enum(["percent", "fixed"]),
    value: z.number().int().min(1).max(1_000_000),
    minAmount: z.number().int().min(0).max(1_000_000),
    maxUses: z.number().int().min(1).max(100_000).nullable(),
    endsAt: z.string().datetime({ offset: true }).nullable(),
    isActive: z.boolean(),
  })
  .refine((c) => c.type === "fixed" || c.value <= 100);

/** Makes or changes a coupon. An owner's is for the whole salon, a professional's for their own
 *  appointments: who it is for comes from who is asking, never from the page. */
export const saveCoupon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => saveInput.parse(input))
  .handler(async ({ data, context }) => {
    const { couponSeat } = await import("@/features/coupons/server/coupons.server");
    const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const seat = await couponSeat(context, data.businessId);
    await assertRateLimit(supabaseAdmin, `save_coupon:${context.userId}`, 30, 10);

    const terms = {
      min_amount: data.minAmount,
      max_uses: data.maxUses,
      ends_at: data.endsAt,
      is_active: data.isActive,
    };
    if (data.id) {
      // What clients were promised stays: the code and the discount are never changed.
      let query = supabaseAdmin
        .from("promotions")
        .update(terms)
        .eq("id", data.id)
        .eq("business_id", data.businessId);
      if (seat.staffId) query = query.eq("staff_id", seat.staffId);
      const { data: saved, error } = await query.select("id");
      if (error) throw new Error(sanitizeDbError(error));
      if (!saved.length) throw new Error("COUPON_UNKNOWN");
      return { ok: true };
    }

    const { count, error: countError } = await supabaseAdmin
      .from("promotions")
      .select("id", { count: "exact", head: true })
      .eq("business_id", data.businessId);
    if (countError) throw new Error(sanitizeDbError(countError));
    if ((count ?? 0) >= MOST_PER_SALON) throw new Error("COUPON_TOO_MANY");
    const { error } = await supabaseAdmin.from("promotions").insert({
      business_id: data.businessId,
      staff_id: seat.staffId,
      created_by: context.userId,
      code: data.code,
      discount_type: data.type,
      discount_value: data.value,
      ...terms,
    });
    if (error?.code === "23505") throw new Error("COUPON_CODE_TAKEN");
    if (error) throw new Error(sanitizeDbError(error));
    return { ok: true };
  });

const applyInput = z.object({ bookingId: z.string().uuid(), code: z.string().max(60) });

/**
 * A client enters a code for the time being kept for them. When the code is one professional's,
 * the appointment goes to that professional if they do this service and are free at that time.
 */
export const applyCoupon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => applyInput.parse(input))
  .handler(async ({ data, context }) => {
    const { tryCoupon } = await import("@/features/coupons/server/coupons.server");
    const { assertRateLimit, clientIpFromHeaders } = await import("@/lib/server/rate-limit.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { getRequest } = await import("@tanstack/react-start/server");
    // Few tries, or codes could be guessed. A phone network shares one address, so it gets more.
    const ip = clientIpFromHeaders(getRequest()?.headers ?? new Headers());
    try {
      await assertRateLimit(supabaseAdmin, `coupon:${context.userId}`, 10, 10);
      await assertRateLimit(supabaseAdmin, `coupon_ip:${ip}`, 60, 10);
    } catch {
      return { problem: "TOO_MANY_TRIES" as const };
    }
    return tryCoupon(supabaseAdmin, { ...data, customerId: context.userId });
  });

/** Deletes a coupon nobody has used. One that was used is stopped instead, so past bookings keep
 *  showing where their price came from. */
export const deleteCoupon = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => salonInput.extend({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { couponSeat } = await import("@/features/coupons/server/coupons.server");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const seat = await couponSeat(context, data.businessId);
    const { count, error: usedError } = await supabaseAdmin
      .from("bookings")
      .select("id", { count: "exact", head: true })
      .eq("promotion_id", data.id);
    if (usedError) throw new Error(sanitizeDbError(usedError));
    if (count) throw new Error("COUPON_IN_USE");
    let query = supabaseAdmin
      .from("promotions")
      .delete()
      .eq("id", data.id)
      .eq("business_id", data.businessId);
    if (seat.staffId) query = query.eq("staff_id", seat.staffId);
    const { error } = await query;
    if (error) throw new Error(sanitizeDbError(error));
    return { ok: true };
  });
