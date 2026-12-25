import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sanitizeDbError } from "@/lib/server/db-error.server";
import {
  assertCanBook,
  assertCustomerAccount,
  resolveServiceLines,
  assertKnownCustomer,
  eligibleStaffIds,
  resolveBranchId,
  holdCore,
  confirmCore,
} from "@/features/booking/server/booking-engine.server";

/**
 * Errors are thrown with these exact codes as the message so the client can map them to a
 * localized string (Project 10 brief §64-65) rather than showing a raw/generic error, RPC
 * name, or Postgres detail.
 */
export const BOOKING_ERROR_CODES = [
  "SLOT_UNAVAILABLE",
  "HOLD_EXPIRED",
  "BOOKING_NOT_FOUND",
  "UNAUTHORIZED_BOOKING",
  "BOOKING_ALREADY_CONFIRMED",
  "INVALID_BOOKING_CONTEXT",
  "SERVICE_UNAVAILABLE",
  "SPECIALIST_UNAVAILABLE",
  "BUSINESS_CLOSED",
  "BUSINESS_FULL",
  "BOOKING_HORIZON_EXCEEDED",
  "MINIMUM_NOTICE_REQUIRED",
  "BOOKING_NOT_MODIFIABLE",
  "NO_ELIGIBLE_SPECIALIST",
  "BOOKING_LIMIT_REACHED",
  "BOOKING_LIMIT_SALON",
  "BOOKING_LIMIT_HOUR",
  "BOOKING_LIMIT_DAY",
  "BOOKING_PAUSED",
  "BOOKING_DEPOSIT_NEEDED",
  "BOOKING_MOVES_OVER",
  "BOOKING_CONFIRMATION_FAILED",
  "CUSTOMER_ACCOUNT_REQUIRED",
] as const;

const holdInputShape = {
  businessId: z.string().uuid(),
  branchId: z.string().uuid().nullable().optional(),
  serviceIds: z.array(z.string().uuid()).min(1).max(10),
  staffId: z.string().uuid().nullable(), // null = "any specialist"
  // `{ offset: true }` is required: the client sends back the exact `slot` string
  // get_available_slots() returned, and PostgREST serializes a timestamptz as
  // "...+00:00" (a valid ISO 8601 offset), not "...Z" — Zod's default .datetime()
  // rejects offset notation and only accepts "Z", which made every real hold
  // attempt fail with a generic "Invalid datetime" input-validation error. Never
  // exercised until now because no business had real bookable services before.
  startsAt: z.string().datetime({ offset: true }),
};

const createHoldInput = z.object({ ...holdInputShape, look: z.string().max(200).optional() });

export const createBookingHold = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => createHoldInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
    const { assertNotPaused, assertPerson, assertWithinLimits, bookingOrigin, rememberOrigin } =
      await import("@/features/booking/server/booking-limits.server");

    assertPerson();
    const origin = bookingOrigin(data.look);
    const { clientRules } = await import("@/features/booking/server/client-rules.server");
    const rules = clientRules(supabaseAdmin, context.userId, origin.device);
    // Trying several times is normal; keeping times from others all day long is not.
    // All asked at once, because someone is waiting; the first "no" in this order is the answer.
    const checks = await Promise.allSettled([
      Promise.all([
        assertRateLimit(supabaseAdmin, `create_hold:${context.userId}`, 12, 10),
        assertRateLimit(supabaseAdmin, `create_hold_day:${context.userId}`, 40, 60 * 24),
        assertRateLimit(supabaseAdmin, `create_hold_device:${origin.device}`, 12, 10),
        assertRateLimit(supabaseAdmin, `create_hold_ip:${origin.ip}`, 40, 10),
      ]).catch(() => {
        throw new Error("BOOKING_LIMIT_REACHED");
      }),
      assertCustomerAccount(supabaseAdmin, context.userId),
      assertNotPaused(supabaseAdmin, context.userId, origin),
      // Said before they fill anything in. The database checks again when the booking is made.
      assertWithinLimits(supabaseAdmin, context.userId, data.businessId, origin),
    ]);
    const no = checks.find((check) => check.status === "rejected");
    if (no) throw no.reason;

    // One time kept per person: the one from before, or from another tab, goes back to everyone.
    await supabaseAdmin
      .from("bookings")
      .update({ status: "expired" })
      .eq("customer_id", context.userId)
      .eq("status", "held");

    const hold = await holdCore(supabaseAdmin, {
      ...data,
      actorUserId: context.userId,
      guestToken: null,
    });
    await rememberOrigin(supabaseAdmin, hold.holdId, origin);
    return { ...hold, deposit: (await rules)?.deposit ?? null };
  });

const confirmHoldInput = z.object({
  holdId: z.string().uuid(),
  idempotencyKey: z.string().min(1).max(100).optional(),
  customerName: z.string().trim().min(1).max(120).optional(),
  customerPhone: z.string().trim().max(20).optional(),
  couponCode: z.string().trim().max(40).optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
  payOnline: z.boolean().optional(),
});

/** Confirms a held slot into a real booking. Re-validates everything — never trusts the hold blindly. */
export const confirmBookingHold = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => confirmHoldInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { withIdempotency } = await import("@/lib/server/idempotency.server");
    const { assertPerson } = await import("@/features/booking/server/booking-limits.server");

    assertPerson();
    // The page checks too. This one cannot be skipped.
    await assertCanBook(supabaseAdmin, context.userId);
    if (data.couponCode) {
      // Or codes could be guessed here instead of on the coupon line.
      const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
      try {
        await assertRateLimit(supabaseAdmin, `coupon_confirm:${context.userId}`, 10, 10);
      } catch {
        throw new Error("BOOKING_LIMIT_REACHED");
      }
    }

    return withIdempotency(
      supabaseAdmin,
      {
        actorId: context.userId,
        operation: "confirm_booking_hold",
        key: data.idempotencyKey ?? data.holdId,
      },
      () =>
        confirmCore(supabaseAdmin, {
          holdId: data.holdId,
          customerName: data.customerName,
          customerPhone: data.customerPhone,
          couponCode: data.couponCode,
          notes: data.notes,
          payOnline: data.payOnline,
          actorUserId: context.userId,
          ownerCheck: (hold) => hold.customer_id === context.userId,
        }),
    );
  });

const cancelHoldInput = z.object({ holdId: z.string().uuid() });

/** Releases a hold early (customer backed out before it expired). */
export const cancelBookingHold = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => cancelHoldInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("bookings")
      .update({ status: "expired" } as never)
      .eq("id", data.holdId)
      .eq("customer_id", context.userId)
      .eq("status", "held");
    if (error) throw new Error(sanitizeDbError(error));
    return { ok: true };
  });

const rescheduleInput = z.object({
  bookingId: z.string().uuid(),
  newStartsAt: z.string().datetime({ offset: true }), // see holdInputShape's startsAt comment
  reason: z.string().trim().max(500).optional(),
});

/**
 * Reschedules via the atomic `reschedule_booking()` DB function (see the booking-engine-
 * core migration) — the new slot is secured before the old one is released, in one
 * transaction, so a failed reschedule never loses the customer's original booking (§43).
 *
 * Project 11 fix: this function previously had NO authorization check beyond "is logged
 * in" — any authenticated caller could reschedule any business's booking by id. Now
 * requires the caller to be either the booking's own customer, or hold `booking.reschedule`
 * for the booking's business/branch (owner/manager/receptionist/confirmation_member/
 * specialist-self via has_permission(), or the legacy owns_business()/staff-row check as a
 * transitional fallback until every business has real membership rows).
 */
export const rescheduleBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => rescheduleInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: old, error: oldErr } = await supabaseAdmin
      .from("bookings")
      .select("id, service_id, staff_id, branch_id, business_id, customer_id")
      .eq("id", data.bookingId)
      .maybeSingle();
    if (oldErr) throw new Error(sanitizeDbError(oldErr));
    if (!old) throw new Error("BOOKING_NOT_MODIFIABLE");

    if (old.customer_id !== context.userId) {
      const { hasPermission } = await import("@/lib/server/permissions.server");
      // Project 13 fix: the old "any staff row at this business" fallback let ANY specialist
      // reschedule any OTHER specialist's booking, contradicting this function's own doc
      // comment ("specialist-self via has_permission()"). Resolving the booking's *own*
      // assigned staff row (not "does the caller have a staff row at all") and passing its
      // user_id as has_permission()'s self-scope target closes that gap — see
      // booking-ops.functions.ts's assertBookingAction for the identical fix applied there.
      const [{ data: assignedStaff }] = await Promise.all([
        supabaseAdmin.from("staff").select("user_id").eq("id", old.staff_id).maybeSingle(),
      ]);
      const assignedStaffUserId = assignedStaff?.user_id ?? null;
      const [permitted, { data: owns }] = await Promise.all([
        hasPermission(
          context,
          old.business_id,
          "booking.reschedule",
          old.branch_id,
          assignedStaffUserId,
        ),
        supabaseAdmin.rpc("owns_business", {
          _user_id: context.userId,
          _salon_id: old.business_id,
        }),
      ]);
      const isAssignedStaff = assignedStaffUserId === context.userId;
      if (!permitted && !owns && !isAssignedStaff) {
        const { logSecurityEvent } = await import("@/lib/server/security-event.server");
        await logSecurityEvent(supabaseAdmin, {
          actorId: context.userId,
          action: "security.bola_attempt",
          targetType: "booking",
          targetId: data.bookingId,
          businessId: old.business_id,
          riskLevel: "high",
          outcome: "denied",
        });
        throw new Error("BOOKING_NOT_MODIFIABLE");
      }
    }

    const { data: svc } = await supabaseAdmin
      .from("services")
      .select("duration_minutes")
      .eq("id", old.service_id)
      .single();
    const { data: staffRow } = await supabaseAdmin
      .from("staff")
      .select("business_id")
      .eq("id", old.staff_id)
      .single();
    if (!staffRow) throw new Error("BOOKING_NOT_MODIFIABLE");
    const { data: bufferMinutes } = await supabaseAdmin.rpc("resolve_buffer_minutes", {
      _business_id: staffRow.business_id,
      _branch_id: old.branch_id,
      _service_id: old.service_id,
    });
    const newStart = new Date(data.newStartsAt);
    const newEnd = new Date(
      newStart.getTime() + ((svc?.duration_minutes ?? 30) + (bufferMinutes ?? 0)) * 60_000,
    );

    const { data: result, error } = await supabaseAdmin.rpc("reschedule_booking", {
      _booking_id: data.bookingId,
      _new_starts_at: newStart.toISOString(),
      _new_ends_at: newEnd.toISOString(),
      _actor_id: context.userId,
      _reason: data.reason,
    });
    if (error) {
      if (error.code === "23P01") throw new Error("SLOT_UNAVAILABLE");
      throw new Error(sanitizeDbError(error));
    }
    return result;
  });

const walkInInput = z
  .object({
    businessId: z.string().uuid(),
    branchId: z.string().uuid().optional(), // omit -> business's Main branch
    serviceIds: z.array(z.string().uuid()).min(1).max(10),
    staffId: z.string().uuid().nullable(), // null = "any available specialist" (brief §17)
    startsAt: z.string().datetime({ offset: true }).optional(), // omit -> right now
    customerId: z.string().uuid().optional(), // a returning customer with no appointment
    customerName: z.string().trim().min(1).max(120).optional(),
    customerPhone: z
      .string()
      .trim()
      .regex(/^\+[1-9]\d{7,14}$/, "Invalid phone")
      .optional(),
    notes: z.string().trim().max(1000).optional(),
  })
  .refine((v) => v.customerId || (v.customerName && v.customerPhone), {
    message: "A walk-in needs either an existing customer or a name and phone number",
  });

/**
 * Books a walk-in — someone being served (or about to be) who never went through the online
 * hold flow, whether or not they have a Dallty account (brief §31: staff walk-ins, guest
 * customers). Any staff member or the business owner can create one for any specialist at the
 * business, not just their own calendar — reception typically books walk-ins on behalf of
 * whichever specialist is free, which createMyAppointment (staff-desk.functions.ts) doesn't
 * cover since it's scoped to the signed-in specialist's own bookings only.
 *
 * Goes straight to 'confirmed', skipping the hold-then-confirm dance entirely: the customer is
 * already physically present (or about to be), so there's nothing to hold a slot against. The
 * bookings_no_overlap exclusion constraint still protects against double-booking the specialist
 * against a concurrent online booking.
 *
 * Explicitly exempted from the Project 10 customer-facing hold->confirm rework (brief §75) —
 * this is a staff-authorized workflow, not a customer-facing one, so it keeps its own shape.
 */
export const createWalkInBooking = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => walkInInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const branchId = await resolveBranchId(supabaseAdmin, data.businessId, data.branchId);

    const { hasPermission } = await import("@/lib/server/permissions.server");
    const [permitted, { data: owns }, { data: staffRow }] = await Promise.all([
      hasPermission(context, data.businessId, "booking.create", branchId),
      supabaseAdmin.rpc("owns_business", {
        _user_id: context.userId,
        _salon_id: data.businessId,
      }),
      supabaseAdmin
        .from("staff")
        .select("id")
        .eq("user_id", context.userId)
        .eq("business_id", data.businessId)
        .maybeSingle(),
    ]);
    if (!permitted && !owns && !staffRow) throw new Error("NOT_AUTHORIZED");
    if (data.customerId) await assertKnownCustomer(supabaseAdmin, data.businessId, data.customerId);

    // Resolve candidate specialist(s): the one explicit choice, or every eligible "any
    // specialist" candidate (brief §17) — same eligibility + retry-until-one-succeeds
    // pattern holdCore() uses, since a walk-in's direct-confirmed insert is protected by the
    // identical bookings_no_overlap exclusion constraint.
    let candidates: string[];
    if (data.staffId) {
      const { data: staffBranch } = await supabaseAdmin
        .from("staff_branches")
        .select("staff_id, staff:staff_id!inner(business_id, is_active)")
        .eq("staff_id", data.staffId)
        .eq("branch_id", branchId)
        .eq("staff.business_id", data.businessId)
        .eq("staff.is_active", true)
        .maybeSingle();
      if (!staffBranch) throw new Error("SPECIALIST_UNAVAILABLE");
      candidates = [data.staffId];
    } else {
      candidates = await eligibleStaffIds(
        supabaseAdmin,
        data.businessId,
        branchId,
        data.serviceIds,
      );
      if (!candidates.length) throw new Error("NO_ELIGIBLE_SPECIALIST");
    }

    const startsAt = data.startsAt ? new Date(data.startsAt) : new Date();
    const { data: business } = await supabaseAdmin
      .from("businesses")
      .select("currency")
      .eq("id", data.businessId)
      .single();

    let lastError: unknown = null;
    for (const staffId of candidates) {
      const lines = await resolveServiceLines(
        supabaseAdmin,
        data.businessId,
        branchId,
        data.serviceIds,
        staffId,
      );
      const totalDuration = lines.reduce((sum, l) => sum + l.durationMinutes, 0);
      const { data: bufferMinutes } = await supabaseAdmin.rpc("resolve_buffer_minutes", {
        _business_id: data.businessId,
        _branch_id: branchId,
        _service_id: lines[0].serviceId,
      });
      const endsAt = new Date(startsAt.getTime() + (totalDuration + (bufferMinutes ?? 0)) * 60_000);
      const totalPrice = lines.reduce((sum, l) => sum + l.price, 0);

      const { data: inserted, error } = await supabaseAdmin
        .from("bookings")
        .insert({
          customer_id: data.customerId ?? null,
          customer_name: data.customerId ? null : (data.customerName ?? null),
          customer_phone: data.customerId ? null : (data.customerPhone ?? null),
          business_id: data.businessId,
          branch_id: branchId,
          service_id: lines[0].serviceId,
          staff_id: staffId,
          starts_at: startsAt.toISOString(),
          ends_at: endsAt.toISOString(),
          status: "confirmed",
          total_price: totalPrice,
          notes: data.notes ?? null,
        } as never)
        .select("id, reference")
        .single();

      if (!error) {
        await supabaseAdmin.from("booking_items").insert(
          lines.map((l, i) => ({
            booking_id: inserted.id,
            service_id: l.serviceId,
            service_name: l.name,
            service_name_ar: l.nameAr,
            duration_minutes: l.durationMinutes,
            price: l.price,
            currency: business?.currency ?? "USD",
            staff_id: staffId,
            business_id: data.businessId,
            sort_order: i,
          })) as never,
        );

        await Promise.all([
          supabaseAdmin.from("admin_audit_log").insert({
            actor_id: context.userId,
            action: "booking.walk_in_created",
            target_type: "booking",
            target_id: inserted.id,
            business_id: data.businessId,
            details: {
              staffId,
              serviceIds: data.serviceIds,
              isGuest: !data.customerId,
              anySpecialist: !data.staffId,
            } as never,
          } as never),
          supabaseAdmin.from("booking_status_history").insert({
            booking_id: inserted.id,
            business_id: data.businessId,
            from_status: null,
            to_status: "confirmed",
            actor_id: context.userId,
            actor_role: "staff",
            reason: "walk_in",
          } as never),
        ]);

        return { id: inserted.id as string, reference: inserted.reference as string, staffId };
      }

      lastError = error;
      const code = (error as { code?: string }).code;
      if (code !== "23505" && code !== "23P01") throw new Error(sanitizeDbError(error));
    }

    void lastError;
    throw new Error("SLOT_UNAVAILABLE");
  });

/** What cancelling or moving means for this client, said before they do it. */
export const myBookingRules = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ bookingId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { clientRules } = await import("@/features/booking/server/client-rules.server");
    const [rules, deposit] = await Promise.all([
      clientRules(supabaseAdmin, context.userId),
      supabaseAdmin
        .from("payment_intents")
        .select("expected_amount, currency")
        .eq("booking_id", data.bookingId)
        .eq("customer_id", context.userId)
        .eq("status", "succeeded")
        .eq("is_deposit", true)
        .limit(1)
        .maybeSingle(),
    ]);
    return {
      changes: rules?.changes ?? 0,
      /** Null while there is no limit. */
      allowed: rules?.allowed ?? null,
      over: rules?.deposit ?? null,
      /** Kept by the salon if the client cancels. */
      deposit: deposit.data && {
        amount: Number(deposit.data.expected_amount),
        currency: deposit.data.currency,
      },
    };
  });

/** After a client cancels. */
export const reportCancelled = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ bookingId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
    const { tellCancelled } = await import("@/features/booking/server/salon-request.server");
    await assertRateLimit(supabaseAdmin, `report_cancelled:${context.userId}`, 20, 10);
    await tellCancelled(supabaseAdmin, data.bookingId, context.userId);
    return { ok: true };
  });
