import {
  eligibleStaffIds,
  resolveServiceLines,
} from "@/features/booking/server/booking-engine.server";
import {
  cleanCode,
  couponProblemIn,
  discountOf,
  type CouponProblem,
} from "@/features/coupons/coupon";
import { notThereYet } from "@/features/payments/server/money-settings.server";
import type { Db } from "@/integrations/supabase/db";
import { sanitizeDbError } from "@/lib/server/db-error.server";

/** Whose coupons this account handles at a salon: all of them (no `staffId`), or their own. */
export async function couponSeat(
  context: {
    supabase: Db;
    userId: string;
    claims: { session_id?: string; amr?: unknown };
  },
  businessId: string,
): Promise<{ staffId: string | null }> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const [{ data: owns }, { data: member, error }] = await Promise.all([
    supabaseAdmin.rpc("owns_business", { _user_id: context.userId, _salon_id: businessId }),
    supabaseAdmin
      .from("staff")
      .select("id")
      .eq("business_id", businessId)
      .eq("user_id", context.userId)
      .eq("is_active", true)
      .limit(1),
  ]);
  if (error) throw new Error(sanitizeDbError(error));
  if (!owns && member.length) return { staffId: member[0].id };
  const { assertCanManageBusiness } =
    await import("@/features/business/server/business-crm.server");
  await assertCanManageBusiness(context, businessId);
  return { staffId: null };
}

type FoundCoupon = {
  id: string;
  problem: CouponProblem | null;
  staffId: string | null;
  type: string;
  value: number;
  minAmount: number;
};

/** The coupon behind a code at this booking's salon, and why it cannot be used, if so. */
export async function findCoupon(
  db: Db,
  bookingId: string,
  code: string,
): Promise<FoundCoupon | null> {
  const { data, error } = await db.rpc("check_coupon", {
    _booking_id: bookingId,
    _code: cleanCode(code),
  });
  if (notThereYet(error)) return null;
  if (error) throw new Error(sanitizeDbError(error));
  const row = data[0];
  return row
    ? {
        id: row.promotion_id,
        problem: couponProblemIn(row.problem ?? undefined),
        staffId: row.staff_id,
        type: row.discount_type,
        value: Number(row.discount_value),
        minAmount: Number(row.min_amount),
      }
    : null;
}

export async function tryCoupon(
  db: Db,
  p: { bookingId: string; code: string; customerId: string },
) {
  const { data: hold, error } = await db
    .from("bookings")
    .select(
      "id, business_id, branch_id, service_id, staff_id, starts_at, ends_at, status, hold_expires_at, total_price, original_price, business:businesses(timezone)",
    )
    .eq("id", p.bookingId)
    .eq("customer_id", p.customerId)
    .maybeSingle();
  if (error) throw new Error(sanitizeDbError(error));
  if (
    hold?.status !== "held" ||
    !hold.hold_expires_at ||
    Date.parse(hold.hold_expires_at) <= Date.now()
  )
    throw new Error("HOLD_EXPIRED");

  const coupon = await findCoupon(db, hold.id, p.code);
  if (!coupon) return { problem: "COUPON_UNKNOWN" as const };
  if (coupon.problem) return { problem: coupon.problem };

  let price = Number(hold.original_price ?? hold.total_price);
  let person: { id: string; name: string } | null = null;
  const switches = coupon.staffId !== null && coupon.staffId !== hold.staff_id;
  if (coupon.staffId) {
    const { data: member } = await db
      .from("staff")
      .select("id, full_name")
      .eq("id", coupon.staffId)
      .eq("business_id", hold.business_id)
      .eq("is_active", true)
      .maybeSingle();
    if (!member) return { problem: "COUPON_UNKNOWN" as const };
    person = { id: member.id, name: member.full_name };
  }

  let move: { staffId: string; endsAt: string; minutes: number } | null = null;
  if (switches && person) {
    const { data: items, error: itemsError } = await db
      .from("booking_items")
      .select("id")
      .eq("booking_id", hold.id);
    if (itemsError) throw new Error(sanitizeDbError(itemsError));
    // Moving works for one service. With several, the price and the time are not only this one's.
    if (items.length !== 1) return { problem: "COUPON_PERSON_SERVICE" as const, person };
    const able = await eligibleStaffIds(db, hold.business_id, hold.branch_id!, [hold.service_id]);
    if (!able.includes(person.id)) return { problem: "COUPON_PERSON_SERVICE" as const, person };
    const start = Date.parse(hold.starts_at);
    const day = new Intl.DateTimeFormat("en-CA", {
      timeZone: hold.business?.timezone ?? "UTC",
    }).format(start);
    const [{ data: slots, error: slotsError }, [line], { data: buffer }] = await Promise.all([
      db.rpc("get_available_slots", {
        _staff_id: person.id,
        _branch_id: hold.branch_id!,
        _service_id: hold.service_id,
        _day: day,
      }),
      resolveServiceLines(db, hold.business_id, hold.branch_id!, [hold.service_id], person.id),
      db.rpc("resolve_buffer_minutes", {
        _business_id: hold.business_id,
        _branch_id: hold.branch_id!,
        _service_id: hold.service_id,
      }),
    ]);
    if (slotsError) throw new Error(sanitizeDbError(slotsError));
    if (!slots.some((s) => s.available && Date.parse(s.slot) === start))
      return { problem: "COUPON_PERSON_BUSY" as const, person };
    price = line.price;
    move = {
      staffId: person.id,
      minutes: line.durationMinutes,
      endsAt: new Date(start + (line.durationMinutes + (buffer ?? 0)) * 60_000).toISOString(),
    };
  }
  if (price < coupon.minAmount)
    return { problem: "COUPON_MIN_AMOUNT" as const, minAmount: coupon.minAmount };

  if (move) {
    // Same appointment, other person. A discount taken earlier goes: it was for the first one.
    const { data: moved, error: moveError } = await db
      .from("bookings")
      .update({
        staff_id: move.staffId,
        ends_at: move.endsAt,
        total_price: price,
        original_price: null,
        discount_amount: 0,
        promotion_id: null,
      })
      .eq("id", hold.id)
      .eq("status", "held")
      .eq("staff_id", hold.staff_id)
      .gt("hold_expires_at", new Date().toISOString())
      .select("id");
    // The database refuses two appointments at once for one person.
    if (moveError?.code === "23P01") return { problem: "COUPON_PERSON_BUSY" as const, person };
    if (moveError) throw new Error(sanitizeDbError(moveError));
    if (!moved.length) throw new Error("HOLD_EXPIRED");
    const { error: itemError } = await db
      .from("booking_items")
      .update({ staff_id: move.staffId, price, duration_minutes: move.minutes })
      .eq("booking_id", hold.id);
    if (itemError) throw new Error(sanitizeDbError(itemError));
  }

  const discount = discountOf(coupon, price);
  return {
    problem: null,
    promo: { id: coupon.id, code: cleanCode(p.code), discount, final: price - discount },
    price,
    person,
    switched: Boolean(move),
  };
}
