import { createServerFn } from "@tanstack/react-start";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sanitizeDbError } from "@/lib/db-error.server";
import type { Database } from "@/integrations/supabase/types";

type AnySupabase = SupabaseClient<Database>;

/**
 * Project 11 Phase 2: the operational booking actions the Confirmation Center / calendar /
 * appointments dashboard needs that had no real server function before this project —
 * confirmation call history, no-show marking, and a unified staff-side cancellation. Kept in
 * a dedicated file (booking-engine.functions.ts is already the largest domain file in the
 * repo) rather than growing that one further, per the "one file per domain" convention —
 * this is its own operational-actions domain, not core hold/reschedule engine logic.
 *
 * Every mutation here goes through has_permission() (Project 11 Phase 1's resolver) with an
 * owns_business()/legacy-staff-row fallback, matching the same transitional pattern used in
 * rescheduleBooking's fix and createWalkInBooking — real permission enforcement where a
 * business has real membership rows, unchanged access for businesses that don't yet.
 */

/**
 * Project 13 security fix: this used to fall back to "does the caller have ANY staff row at
 * this business" whenever has_permission()/owns_business() said no -- meant as legacy
 * compatibility for businesses without real business_memberships rows configured yet, but
 * since it checked staff existence, not identity, it actually let ANY specialist confirm/
 * no-show/cancel/view-history on ANY OTHER specialist's booking too, contradicting this
 * function's own original doc comment ("specialist-self via has_permission()"). Compounded by
 * self-scope itself being a no-op (fixed separately in has_permission()).
 *
 * `assignedStaffId` (the specific booking's staff_id, when known) narrows the fallback to
 * "is the caller precisely the assigned staff for THIS booking" and is also passed to
 * has_permission() as the self-scope target, so a specialist's real self-scoped grant
 * (booking.confirm/view) now correctly resolves without needing the fallback at all in a
 * fully-configured business. `allowAssignedStaffFallback` must be explicitly opted into per
 * call site: true only for actions the specialist role is actually meant to hold on their own
 * booking (confirm, view); left false for no_show/cancel, which specialist never held even
 * with a working self-scope grant (confirmed via the live role_permissions seed) -- so those
 * two stay owner/manager/receptionist/confirmation_member territory regardless of staff
 * assignment, closing the over-grant rather than just re-scoping it.
 */
async function assertBookingAction(
  supabaseAdmin: AnySupabase,
  context: { userId: string },
  businessId: string,
  branchId: string | null,
  permissionKey: string,
  options: { assignedStaffId?: string | null; allowAssignedStaffFallback?: boolean } = {},
) {
  const { hasPermission } = await import("@/lib/permissions.server");

  let assignedStaffUserId: string | null = null;
  if (options.assignedStaffId) {
    const { data: assignedStaff } = await supabaseAdmin
      .from("staff")
      .select("user_id")
      .eq("id", options.assignedStaffId)
      .maybeSingle();
    assignedStaffUserId = assignedStaff?.user_id ?? null;
  }

  const [permitted, { data: owns }] = await Promise.all([
    hasPermission(context as never, businessId, permissionKey, branchId, assignedStaffUserId),
    supabaseAdmin.rpc("owns_business", { _user_id: context.userId, _salon_id: businessId }),
  ]);

  const isAssignedStaff =
    options.allowAssignedStaffFallback === true && assignedStaffUserId === context.userId;

  if (!permitted && !owns && !isAssignedStaff) {
    const { logSecurityEvent } = await import("@/lib/security-event.server");
    await logSecurityEvent(supabaseAdmin, {
      actorId: context.userId,
      action: "security.bola_attempt",
      targetType: "business",
      targetId: businessId,
      businessId,
      riskLevel: "high",
      outcome: "denied",
      details: { permissionKey },
    });
    throw new Error("NOT_AUTHORIZED");
  }
}

const recordCallInput = z.object({
  bookingId: z.string().uuid(),
  outcome: z.enum([
    "pending",
    "called",
    "no_answer",
    "confirmed",
    "reschedule_requested",
    "cancelled",
    "wrong_number",
  ]),
  note: z.string().trim().max(1000).optional(),
});

/**
 * Records one confirmation-call attempt (brief §5-7: full call queue history, not the single
 * overwritten summary column recordBookingConfirmation left behind). Also updates the
 * booking's summary confirmation_status to keep it consistent with the richer call-level
 * outcome, using the same summary enum recordBookingConfirmation already writes
 * (not_required/pending/confirmed/unreachable/declined) — reschedule_requested and cancelled
 * outcomes intentionally leave the summary at 'pending' (a reschedule/cancellation is a
 * separate action the UI triggers next, not something this call alone performs).
 */
export const recordConfirmationCall = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => recordCallInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: booking, error: bookingErr } = await supabaseAdmin
      .from("bookings")
      .select("id, business_id, branch_id, staff_id, confirmation_status")
      .eq("id", data.bookingId)
      .maybeSingle();
    if (bookingErr) throw new Error(sanitizeDbError(bookingErr));
    if (!booking) throw new Error("BOOKING_NOT_MODIFIABLE");
    if (booking.confirmation_status === "not_required") throw new Error("BOOKING_NOT_MODIFIABLE");

    await assertBookingAction(
      supabaseAdmin,
      context,
      booking.business_id,
      booking.branch_id,
      "booking.confirm",
      { assignedStaffId: booking.staff_id, allowAssignedStaffFallback: true },
    );

    const summaryByOutcome: Record<string, "pending" | "confirmed" | "unreachable" | "declined"> = {
      pending: "pending",
      called: "pending",
      no_answer: "unreachable",
      confirmed: "confirmed",
      reschedule_requested: "pending",
      cancelled: "declined",
      wrong_number: "unreachable",
    };

    const [{ error: callError }] = await Promise.all([
      supabaseAdmin.from("booking_confirmation_calls").insert({
        booking_id: data.bookingId,
        business_id: booking.business_id,
        staff_user_id: context.userId,
        outcome: data.outcome,
        note: data.note ?? null,
      } as never),
      supabaseAdmin
        .from("bookings")
        .update({
          confirmation_status: summaryByOutcome[data.outcome],
          confirmation_attempted_at: new Date().toISOString(),
          confirmed_by: context.userId,
          confirmation_notes: data.note ?? null,
        } as never)
        .eq("id", data.bookingId),
    ]);
    if (callError) throw new Error(sanitizeDbError(callError));

    return { ok: true };
  });

/** Every recorded call attempt for a booking, newest first — the queue's history panel. */
export const listConfirmationCalls = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ bookingId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: booking, error: bookingErr } = await supabaseAdmin
      .from("bookings")
      .select("business_id, branch_id, staff_id")
      .eq("id", data.bookingId)
      .maybeSingle();
    if (bookingErr) throw new Error(sanitizeDbError(bookingErr));
    if (!booking) return [];

    await assertBookingAction(
      supabaseAdmin,
      context,
      booking.business_id,
      booking.branch_id,
      "booking.confirm",
      { assignedStaffId: booking.staff_id, allowAssignedStaffFallback: true },
    );

    const { data: rows, error } = await supabaseAdmin
      .from("booking_confirmation_calls")
      .select("id, staff_user_id, outcome, note, created_at")
      .eq("booking_id", data.bookingId)
      .order("created_at", { ascending: false });
    if (error) throw new Error(sanitizeDbError(error));
    return rows ?? [];
  });

const noShowInput = z.object({
  bookingId: z.string().uuid(),
  reason: z.string().trim().max(500).optional(),
});

/**
 * Marks a booking as a no-show (brief §28). booking_status.no_show has existed since Project
 * 05 but nothing ever set it — this is its first real writer. The bookings_no_overlap
 * exclusion constraint only covers held/pending/confirmed (see the booking-engine-core
 * migration), so flipping to no_show automatically frees the slot with zero extra logic,
 * same as cancellation.
 *
 * Project 12: reads the business's no_show_charge_policy (brief §87-88 — business/country
 * policy determines financial treatment, never hardcoded) and records which one applied.
 * 'retain_deposit' needs no ledger action — a deposit already collected simply isn't
 * refunded, which is already this codebase's default (no automatic refund exists anywhere).
 * 'full_charge' is recorded as intent only: no payment gateway exists in this environment to
 * actually collect from a no-show customer, so this is honestly a flag for staff to follow
 * up manually, not a fabricated auto-charge.
 */
export const markNoShow = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => noShowInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: booking, error: bookingErr } = await supabaseAdmin
      .from("bookings")
      .select("id, business_id, branch_id, status, payment_status")
      .eq("id", data.bookingId)
      .maybeSingle();
    if (bookingErr) throw new Error(sanitizeDbError(bookingErr));
    if (!booking) throw new Error("BOOKING_NOT_MODIFIABLE");
    if (booking.status !== "confirmed") throw new Error("BOOKING_NOT_MODIFIABLE");

    await assertBookingAction(
      supabaseAdmin,
      context,
      booking.business_id,
      booking.branch_id,
      "booking.no_show",
    );

    const { data: business } = await supabaseAdmin
      .from("businesses")
      .select("no_show_charge_policy")
      .eq("id", booking.business_id)
      .single();
    const policy = business?.no_show_charge_policy ?? "no_charge";

    const { error } = await supabaseAdmin
      .from("bookings")
      .update({ status: "no_show" } as never)
      .eq("id", data.bookingId)
      .eq("status", "confirmed");
    if (error) throw new Error(sanitizeDbError(error));

    const policyNote =
      policy === "no_charge"
        ? null
        : policy === "retain_deposit"
          ? "Policy: deposit retained (no refund issued)."
          : "Policy: full charge — no payment gateway exists, follow up manually to collect.";

    await Promise.all([
      supabaseAdmin.from("booking_status_history").insert({
        booking_id: data.bookingId,
        business_id: booking.business_id,
        from_status: booking.status,
        to_status: "no_show",
        actor_id: context.userId,
        reason: [data.reason, policyNote].filter(Boolean).join(" ") || null,
      } as never),
      supabaseAdmin.from("admin_audit_log").insert({
        actor_id: context.userId,
        action: "booking.no_show",
        target_type: "booking",
        target_id: data.bookingId,
        business_id: booking.business_id,
        details: {
          reason: data.reason ?? null,
          noShowChargePolicy: policy,
          paymentStatusAtNoShow: booking.payment_status,
        } as never,
      } as never),
    ]);

    return { ok: true, noShowChargePolicy: policy };
  });

const cancelInput = z.object({
  bookingId: z.string().uuid(),
  reason: z.string().trim().max(500).optional(),
});

/**
 * Unified staff-side cancellation (brief §27) — replaces the raw client-side
 * `.update({status:"cancelled"})` calls in admin/appointments.tsx with a real, audited,
 * permission-checked function. Deliberately does NOT touch the customer-facing cancellation
 * path (bookings.tsx's own direct update) — that flow was extensively hardened and live-
 * tested in Project 10 days before this project started; migrating it onto this function too
 * is real, separate follow-up work, not bundled in here to avoid destabilizing a just-shipped
 * customer surface for a staff-dashboard-scoped brief.
 */
export const cancelBookingStaff = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => cancelInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: booking, error: bookingErr } = await supabaseAdmin
      .from("bookings")
      .select("id, business_id, branch_id, status")
      .eq("id", data.bookingId)
      .maybeSingle();
    if (bookingErr) throw new Error(sanitizeDbError(bookingErr));
    if (!booking) throw new Error("BOOKING_NOT_MODIFIABLE");
    if (!["pending", "confirmed", "held"].includes(booking.status)) {
      throw new Error("BOOKING_NOT_MODIFIABLE");
    }

    await assertBookingAction(
      supabaseAdmin,
      context,
      booking.business_id,
      booking.branch_id,
      "booking.cancel",
    );

    const { error } = await supabaseAdmin
      .from("bookings")
      .update({ status: "cancelled" } as never)
      .eq("id", data.bookingId)
      .eq("status", booking.status);
    if (error) throw new Error(sanitizeDbError(error));

    await Promise.all([
      supabaseAdmin.from("booking_status_history").insert({
        booking_id: data.bookingId,
        business_id: booking.business_id,
        from_status: booking.status,
        to_status: "cancelled",
        actor_id: context.userId,
        actor_role: "staff",
        reason: data.reason ?? null,
      } as never),
      supabaseAdmin.from("admin_audit_log").insert({
        actor_id: context.userId,
        action: "booking.cancelled_by_staff",
        target_type: "booking",
        target_id: data.bookingId,
        business_id: booking.business_id,
        details: { reason: data.reason ?? null } as never,
      } as never),
    ]);

    return { ok: true };
  });

/** Immutable operational history for a booking — created/confirmed/rescheduled/cancelled/etc. */
export const listBookingHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ bookingId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: booking, error: bookingErr } = await supabaseAdmin
      .from("bookings")
      .select("business_id, branch_id, customer_id, staff_id")
      .eq("id", data.bookingId)
      .maybeSingle();
    if (bookingErr) throw new Error(sanitizeDbError(bookingErr));
    if (!booking) return [];

    if (booking.customer_id !== context.userId) {
      await assertBookingAction(
        supabaseAdmin,
        context,
        booking.business_id,
        booking.branch_id,
        "booking.view",
        { assignedStaffId: booking.staff_id, allowAssignedStaffFallback: true },
      );
    }

    const { data: rows, error } = await supabaseAdmin
      .from("booking_status_history")
      .select("id, from_status, to_status, actor_id, actor_role, reason, created_at")
      .eq("booking_id", data.bookingId)
      .order("created_at");
    if (error) throw new Error(sanitizeDbError(error));
    return rows ?? [];
  });

/* ------------------------------ the desk (agenda) ----------------------------- */

const DESK_STATUSES = ["pending", "confirmed", "completed", "cancelled", "no_show"] as const;

const agendaInput = z.object({
  businessId: z.string().uuid(),
  from: z.string().datetime({ offset: true }),
  to: z.string().datetime({ offset: true }),
  status: z.enum(DESK_STATUSES).optional(),
});

/**
 * Appointments of one business in a period, with every name resolved (account holders AND
 * walk-in guests). Owners and roles holding booking.view see the whole business; a specialist
 * only ever gets their own book, decided here and never from the client.
 */
export const listAgenda = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => agendaInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { hasPermission } = await import("@/lib/permissions.server");

    const [canViewAll, { data: owns }, { data: isAdmin }, { data: staffRow }] = await Promise.all([
      hasPermission(context, data.businessId, "booking.view"),
      supabaseAdmin.rpc("owns_business", { _user_id: context.userId, _salon_id: data.businessId }),
      supabaseAdmin.rpc("is_platform_admin", { _user_id: context.userId }),
      supabaseAdmin
        .from("staff")
        .select("id")
        .eq("user_id", context.userId)
        .eq("business_id", data.businessId)
        .limit(1)
        .maybeSingle(),
    ]);
    const everyone = Boolean(canViewAll || owns || isAdmin);
    if (!everyone && !staffRow) throw new Error("NOT_AUTHORIZED");
    if (everyone) {
      // Same second-factor rule as the client book: this returns names and phone numbers.
      const { assertStepUpComplete } = await import("@/lib/step-up.server");
      await assertStepUpComplete(supabaseAdmin, context.userId, context.claims.session_id);
    }

    let query = supabaseAdmin
      .from("bookings")
      .select(
        "id, reference, business_id, branch_id, customer_id, customer_name, customer_phone, service_id, staff_id, starts_at, ends_at, status, total_price, payment_status, confirmation_status, notes, services(name, name_ar), staff(full_name), booking_items(service_name, service_name_ar, sort_order)",
      )
      .eq("business_id", data.businessId)
      .in("status", data.status ? [data.status] : [...DESK_STATUSES])
      .gte("starts_at", data.from)
      .lt("starts_at", data.to);
    if (!everyone) query = query.eq("staff_id", staffRow!.id);
    const { data: rows, error } = await query.order("starts_at").limit(1000);
    if (error) throw new Error(sanitizeDbError(error));

    const customerIds = [
      ...new Set((rows ?? []).map((b) => b.customer_id).filter((id): id is string => id !== null)),
    ];
    const { data: profiles } = customerIds.length
      ? await supabaseAdmin.from("profiles").select("id, full_name, phone").in("id", customerIds)
      : { data: [] };
    const profileById = new Map((profiles ?? []).map((p) => [p.id, p]));

    return (rows ?? []).map((b) => {
      const profile = b.customer_id ? profileById.get(b.customer_id) : undefined;
      const items = [...(b.booking_items ?? [])].sort((x, y) => x.sort_order - y.sort_order);
      const names = items.length
        ? items.map((i) => ({ name: i.service_name, ar: i.service_name_ar }))
        : [{ name: b.services?.name ?? "", ar: b.services?.name_ar ?? null }];
      return {
        id: b.id,
        reference: b.reference,
        businessId: b.business_id,
        branchId: b.branch_id,
        customerId: b.customer_id,
        customerName: profile?.full_name || b.customer_name || null,
        customerPhone: profile?.phone || b.customer_phone || null,
        serviceId: b.service_id,
        serviceName: names.map((n) => n.name).join(", "),
        serviceNameAr: names.map((n) => n.ar || n.name).join("، "),
        staffId: b.staff_id,
        staffName: b.staff?.full_name ?? "",
        startsAt: b.starts_at,
        endsAt: b.ends_at,
        status: b.status as (typeof DESK_STATUSES)[number],
        totalPrice: Number(b.total_price ?? 0),
        paymentStatus: b.payment_status,
        confirmationStatus: b.confirmation_status,
        notes: b.notes,
      };
    });
  });

const changeInput = z.discriminatedUnion("action", [
  z.object({
    bookingId: z.string().uuid(),
    action: z.enum(["accept", "cancel", "complete", "reopen"]),
  }),
  z.object({
    bookingId: z.string().uuid(),
    action: z.literal("move"),
    startsAt: z.string().datetime({ offset: true }),
    staffId: z.string().uuid().optional(),
  }),
  z.object({
    bookingId: z.string().uuid(),
    action: z.literal("note"),
    note: z.string().trim().max(1000),
  }),
]);

const TRANSITIONS = {
  accept: { from: ["pending"], to: "confirmed" },
  cancel: { from: ["pending", "confirmed"], to: "cancelled" },
  complete: { from: ["confirmed"], to: "completed" },
  // A wrong tap on "Done" or "Didn't come" must be repairable.
  reopen: { from: ["completed", "no_show"], to: "confirmed" },
} as const;

/**
 * The one way the desk changes an appointment: accept, cancel, done, put back, move, note.
 * Checks the caller's permission for that action, checks the appointment is still in a state
 * where the action makes sense, and writes the history. A specialist may do all of this on
 * their own appointments (they already could through row-level security), never on a
 * colleague's, and may not hand an appointment to somebody else.
 */
export const changeAppointment = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => changeInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: booking, error: bookingErr } = await supabaseAdmin
      .from("bookings")
      .select("id, business_id, branch_id, staff_id, status, starts_at, ends_at")
      .eq("id", data.bookingId)
      .maybeSingle();
    if (bookingErr) throw new Error(sanitizeDbError(bookingErr));
    if (!booking) throw new Error("BOOKING_NOT_MODIFIABLE");

    const newStaffId =
      data.action === "move" && data.staffId && data.staffId !== booking.staff_id
        ? data.staffId
        : null;
    const permission =
      data.action === "move"
        ? "booking.reschedule"
        : data.action === "cancel"
          ? "booking.cancel"
          : "booking.confirm";
    await assertBookingAction(
      supabaseAdmin,
      context,
      booking.business_id,
      booking.branch_id,
      permission,
      // Without the assigned person the self-scoped grant cannot match either, so handing an
      // appointment to a colleague stays with owners, managers and the front desk.
      newStaffId ? {} : { assignedStaffId: booking.staff_id, allowAssignedStaffFallback: true },
    );

    if (data.action === "note") {
      const { error } = await supabaseAdmin
        .from("bookings")
        .update({ notes: data.note || null })
        .eq("id", booking.id);
      if (error) throw new Error(sanitizeDbError(error));
      return { ok: true };
    }

    if (data.action === "move") {
      if (!["pending", "confirmed"].includes(booking.status)) {
        throw new Error("BOOKING_NOT_MODIFIABLE");
      }
      if (newStaffId) {
        const { data: target } = await supabaseAdmin
          .from("staff")
          .select("id, staff_branches!inner(branch_id)")
          .eq("id", newStaffId)
          .eq("business_id", booking.business_id)
          .eq("is_active", true)
          .eq("staff_branches.branch_id", booking.branch_id)
          .maybeSingle();
        if (!target) throw new Error("SPECIALIST_UNAVAILABLE");
      }
      const starts = new Date(data.startsAt);
      const length = +new Date(booking.ends_at) - +new Date(booking.starts_at);
      const { data: moved, error } = await supabaseAdmin
        .from("bookings")
        .update({
          starts_at: starts.toISOString(),
          ends_at: new Date(+starts + length).toISOString(),
          ...(newStaffId ? { staff_id: newStaffId } : {}),
        })
        .eq("id", booking.id)
        .eq("status", booking.status)
        .select("id");
      // The database itself refuses two active appointments at once for one person.
      if (error?.code === "23P01" || error?.code === "23505") throw new Error("SLOT_UNAVAILABLE");
      if (error) throw new Error(sanitizeDbError(error));
      if (!moved?.length) throw new Error("BOOKING_NOT_MODIFIABLE");
      if (newStaffId) {
        await supabaseAdmin
          .from("booking_items")
          .update({ staff_id: newStaffId })
          .eq("booking_id", booking.id);
      }
      await supabaseAdmin.from("admin_audit_log").insert({
        actor_id: context.userId,
        action: "booking.rescheduled",
        target_type: "booking",
        target_id: booking.id,
        business_id: booking.business_id,
        details: {
          old_starts_at: booking.starts_at,
          new_starts_at: starts.toISOString(),
          old_staff_id: booking.staff_id,
          new_staff_id: newStaffId ?? booking.staff_id,
        } as never,
      } as never);
      return { ok: true };
    }

    const { from, to } = TRANSITIONS[data.action];
    if (!(from as readonly string[]).includes(booking.status)) {
      throw new Error("BOOKING_NOT_MODIFIABLE");
    }
    const { data: changed, error } = await supabaseAdmin
      .from("bookings")
      .update({ status: to })
      .eq("id", booking.id)
      .eq("status", booking.status)
      .select("id");
    if (error?.code === "23P01" || error?.code === "23505") throw new Error("SLOT_UNAVAILABLE");
    if (error) throw new Error(sanitizeDbError(error));
    if (!changed?.length) throw new Error("BOOKING_NOT_MODIFIABLE");

    await supabaseAdmin.from("booking_status_history").insert({
      booking_id: booking.id,
      business_id: booking.business_id,
      from_status: booking.status,
      to_status: to,
      actor_id: context.userId,
      actor_role: "staff",
    } as never);
    return { ok: true };
  });
