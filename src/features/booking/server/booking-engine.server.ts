import { couponProblemIn, discountOf } from "@/features/coupons/coupon";
import type { Db } from "@/integrations/supabase/db";
import { sanitizeDbError } from "@/lib/server/db-error.server";
import { depositFor } from "@/features/booking/server/client-rules.server";
import { isRealNumber } from "@/lib/phone";
import { freeAt, isSalonCalendar } from "@/features/booking/any-specialist";
import { isOpeningTime } from "@/features/booking/opening-times";

const HOLD_DURATION_MINUTES = 10;
/** Longer than the payment page stays open, so a payment never lands on a time given away. */
const PAYING_MINUTES = 40;
const LONGEST_HOLD_MINUTES = 90;

/** Each try to pay keeps the time a little longer, but nobody blocks it all day by never paying. */
export function payingUntil(heldSince: string, now = Date.now()): Date {
  return new Date(
    Math.min(now + PAYING_MINUTES * 60_000, Date.parse(heldSince) + LONGEST_HOLD_MINUTES * 60_000),
  );
}

/**
 * Public customer booking is customer-only (brief: privileged identities must never be
 * silently treated as a customer). Checked globally, not per-business -- an owner/manager at
 * Business A is still blocked from booking as a "customer" at Business B; the account TYPE is
 * what's restricted, not the relationship to the specific business being booked.
 *
 * Two role systems exist in this codebase and neither alone is complete: `user_roles` covers
 * the coarse platform roles (business_owner/specialist/admin/super_admin), while
 * manager/receptionist/confirmation_member only ever show up as active `business_memberships`
 * rows (Project 11 RBAC). `businesses.owner_id` is checked directly too since ownership isn't
 * guaranteed to also have a mirrored membership row. A plain customer has no rows in any of
 * the three.
 */
export async function assertCustomerAccount(supabase: Db, userId: string) {
  const [{ data: roleRows }, { data: ownedBusiness }, { data: membership }] = await Promise.all([
    supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId)
      .in("role", ["business_owner", "specialist", "admin", "super_admin"])
      .limit(1),
    supabase.from("businesses").select("id").eq("owner_id", userId).limit(1),
    supabase
      .from("business_memberships")
      .select("id")
      .eq("user_id", userId)
      .eq("status", "active")
      .is("deleted_at", null)
      .limit(1),
  ]);

  if (
    (roleRows?.length ?? 0) > 0 ||
    (ownedBusiness?.length ?? 0) > 0 ||
    (membership?.length ?? 0) > 0
  ) {
    throw new Error("CUSTOMER_ACCOUNT_REQUIRED");
  }
}

/** Before any appointment is made: a client's account, with a number the salon can call. */
export async function assertCanBook(db: Db, userId: string) {
  const [, { data: person }] = await Promise.all([
    assertCustomerAccount(db, userId),
    db.from("profiles").select("phone").eq("id", userId).maybeSingle(),
  ]);
  if (!isRealNumber(person?.phone ?? "")) throw new Error("PHONE_REQUIRED");
}

/**
 * Resolves a business-supplied (client-requested, never trusted blindly) branch id, or falls
 * back to the business's Main branch when the client didn't send one (e.g. single-branch
 * businesses never show a branch picker — Project 09 Phase 6). The browser is never
 * authoritative for which branch a booking lands in (Project 10 brief §2) — this re-validates
 * that the id, if supplied, is actually an active branch of THIS business before using it.
 */
export async function resolveBranchId(
  supabaseAdmin: Db,
  businessId: string,
  requestedBranchId: string | null | undefined,
) {
  if (!requestedBranchId) {
    const { resolveMainBranchId } = await import("@/features/business/server/branch.server");
    return resolveMainBranchId(supabaseAdmin, businessId);
  }
  const { data, error } = await supabaseAdmin
    .from("business_branches")
    .select("id")
    .eq("id", requestedBranchId)
    .eq("business_id", businessId)
    .eq("status", "active")
    .maybeSingle();
  if (error) throw new Error(sanitizeDbError(error));
  if (!data) throw new Error("INVALID_BOOKING_CONTEXT");
  return data.id;
}

/**
 * A salon may only attach an account to a booking when that person already booked there.
 * Otherwise any salon could book a stranger's id and read their name and phone number.
 */
export async function assertKnownCustomer(
  supabaseAdmin: Db,
  businessId: string,
  customerId: string,
) {
  const { data, error } = await supabaseAdmin
    .from("bookings")
    .select("id")
    .eq("business_id", businessId)
    .eq("customer_id", customerId)
    .limit(1);
  if (error) throw new Error(sanitizeDbError(error));
  if (!data?.length) throw new Error("INVALID_BOOKING_CONTEXT");
}

/**
 * Resolves selected services' effective duration/price server-side — never trusts a
 * client-supplied total. Branch-aware pricing hierarchy (most specific wins, same nullable-
 * override shape used everywhere else in the branch schema — Project 09 Phase 1):
 *   1. staff_services row scoped to THIS branch (staff_id, service_id, branch_id = _branchId)
 *   2. staff_services row with branch_id IS NULL (staff's global custom price/duration)
 *   3. branch_services row for (branchId, serviceId) — business's branch-level override
 *   4. services.discount_price / services.price / services.duration_minutes — the base default
 * Closes the previously-documented Project 09 gap: branch_services existed since Phase 1 but
 * was never consulted by the actual booking-price-resolution path (recorded PENDING in the
 * master architecture doc's Project 09 entry) — this is the first real consumer.
 */
export async function resolveServiceLines(
  supabaseAdmin: Db,
  businessId: string,
  branchId: string,
  serviceIds: string[],
  staffId: string,
) {
  const { data: services, error: svcErr } = await supabaseAdmin
    .from("services")
    .select("id, name, name_ar, duration_minutes, price, discount_price, is_active, business_id")
    .in("id", serviceIds);
  if (svcErr) throw new Error(sanitizeDbError(svcErr));
  if (!services || services.length !== serviceIds.length) throw new Error("SERVICE_UNAVAILABLE");
  for (const s of services) {
    if (!s.is_active || s.business_id !== businessId) throw new Error("SERVICE_UNAVAILABLE");
  }

  const [{ data: staffOverrides, error: ovErr }, { data: branchOverrides, error: brErr }] =
    await Promise.all([
      supabaseAdmin
        .from("staff_services")
        .select("service_id, branch_id, custom_price, custom_duration_minutes")
        .eq("staff_id", staffId)
        .in("service_id", serviceIds),
      supabaseAdmin
        .from("branch_services")
        .select("service_id, price, duration_minutes")
        .eq("branch_id", branchId)
        .eq("is_active", true)
        .in("service_id", serviceIds),
    ]);
  if (ovErr) throw new Error(sanitizeDbError(ovErr));
  if (brErr) throw new Error(sanitizeDbError(brErr));

  const branchOverrideByService = new Map((branchOverrides ?? []).map((o) => [o.service_id, o]));
  // Prefer the branch-specific staff_services row over the staff's global one when both exist.
  const staffOverrideByService = new Map<
    string,
    { custom_price: number | null; custom_duration_minutes: number | null }
  >();
  for (const o of staffOverrides ?? []) {
    const existing = staffOverrideByService.get(o.service_id);
    if (!existing || o.branch_id === branchId) {
      staffOverrideByService.set(o.service_id, o);
    }
  }

  // Preserve the order the client selected them in, not the DB's arbitrary return order.
  return serviceIds.map((id) => {
    const s = services.find((x: { id: string }) => x.id === id)!;
    const staffOv = staffOverrideByService.get(id);
    const branchOv = branchOverrideByService.get(id);
    return {
      serviceId: s.id,
      name: s.name as string,
      nameAr: s.name_ar as string | null,
      durationMinutes:
        staffOv?.custom_duration_minutes ?? branchOv?.duration_minutes ?? s.duration_minutes,
      price: Number(staffOv?.custom_price ?? branchOv?.price ?? s.discount_price ?? s.price),
    };
  });
}

/** Staff eligible for every selected service AND actually assigned to the requested branch —
 * never offers (or lets a hold be created against) a specialist who doesn't work there
 * (Project 10 brief §2: branch is never client-authoritative). */
export async function eligibleStaffIds(
  supabaseAdmin: Db,
  businessId: string,
  branchId: string,
  serviceIds: string[],
) {
  const [{ data: svcRows, error: svcErr }, { data: branchRows, error: branchErr }] =
    await Promise.all([
      supabaseAdmin
        .from("staff_services")
        .select("staff_id, service_id, staff:staff_id!inner(is_active, business_id)")
        .eq("staff.business_id", businessId)
        .in("service_id", serviceIds),
      supabaseAdmin.from("staff_branches").select("staff_id").eq("branch_id", branchId),
    ]);
  if (svcErr) throw new Error(sanitizeDbError(svcErr));
  if (branchErr) throw new Error(sanitizeDbError(branchErr));

  const branchStaffIds = new Set((branchRows ?? []).map((r) => r.staff_id));
  const counts = new Map<string, number>();
  for (const row of svcRows ?? []) {
    const staff = row.staff as { is_active?: boolean } | null;
    if (!staff?.is_active || !branchStaffIds.has(row.staff_id)) continue;
    counts.set(row.staff_id, (counts.get(row.staff_id) ?? 0) + 1);
  }
  // A staff member qualifies only if they're assigned to EVERY selected service (§16).
  return [...counts.entries()]
    .filter(([, count]) => count === serviceIds.length)
    .map(([staffId]) => staffId)
    .sort(); // stable, deterministic tie-breaker (§15) — not random.
}

/**
 * Who a request can be written down for at a salon we list that has not joined. Nobody there has
 * a calendar with us, so its opening hours decide, and Dallty calls the salon to ask. Without a
 * team it gets one row in the salon's own name, because every booking needs someone.
 */
async function requestableStaffIds(
  db: Db,
  p: {
    businessId: string;
    name: string;
    branchId: string;
    startsAt: Date;
    timezone: string | null;
  },
) {
  const [{ data: hours, error: hoursErr }, { data: team, error: teamErr }] = await Promise.all([
    db.from("branch_hours").select("weekday, opens_at, closes_at").eq("branch_id", p.branchId),
    db
      .from("staff")
      .select("id, full_name")
      .eq("business_id", p.businessId)
      .eq("is_active", true)
      .is("deleted_at", null)
      .order("id"),
  ]);
  if (hoursErr) throw new Error(sanitizeDbError(hoursErr));
  if (teamErr) throw new Error(sanitizeDbError(teamErr));
  if (!isOpeningTime(p.startsAt, hours, p.timezone)) throw new Error("SLOT_UNAVAILABLE");

  if (team.length) {
    const calendars = team.filter((m) => isSalonCalendar(m, p.name));
    return [...team.filter((m) => !calendars.includes(m)), ...calendars].map((m) => m.id);
  }
  const { data: calendar, error } = await db
    .from("staff")
    .insert({ business_id: p.businessId, full_name: p.name })
    .select("id")
    .single();
  if (error) throw new Error(sanitizeDbError(error));
  return [calendar.id];
}

type HoldParams = {
  businessId: string;
  branchId?: string | null;
  serviceIds: string[];
  staffId: string | null;
  startsAt: string;
  actorUserId: string | null;
  guestToken: string | null;
};

/**
 * Creates a server-side hold. The ONLY thing that makes this safe under concurrent requests is
 * the `bookings_no_overlap` exclusion constraint (see the booking-engine-core migration) — this
 * function does not itself implement locking; it just issues one INSERT per candidate and lets
 * Postgres decide atomically. Never trusts client-supplied price/duration/end-time/branch (§12)
 * — everything is recomputed here from `services`/`staff_services`/`branch_services`.
 *
 * Called from createBookingHold, the one entry point now that every booking requires a
 * signed-in customer account. Still accepts an (always-null) guestToken in its params —
 * that ownership mechanism predates this and isn't worth ripping out of a private helper
 * with no other caller, but nothing constructs a non-null one anymore.
 */
export async function holdCore(supabaseAdmin: Db, params: HoldParams) {
  const { logSecurityEvent } = await import("@/lib/server/security-event.server");
  const branch = resolveBranchId(supabaseAdmin, params.businessId, params.branchId);
  branch.catch(() => {}); // Its problem is told further down, after the salon's own.
  const [{ data: business, error: bizErr }] = await Promise.all([
    supabaseAdmin
      .from("businesses")
      .select(
        "id, timezone, currency, min_notice_hours, max_booking_days, booking_confirmation, hold_minutes, country_code, owner_id, name, is_active, status, marketplace_status, deleted_at",
      )
      .eq("id", params.businessId)
      .maybeSingle(),
    supabaseAdmin.rpc("sweep_expired_holds"),
  ]);
  if (bizErr) throw new Error(sanitizeDbError(bizErr));
  // An owner may try their own page before the team has approved it. Nobody else books it.
  if (
    !business ||
    !business.is_active ||
    business.deleted_at ||
    business.status === "suspended" ||
    (business.marketplace_status !== "approved" && business.owner_id !== params.actorUserId)
  ) {
    throw new Error("BUSINESS_CLOSED");
  }
  if (business.owner_id) {
    const { salonPlanIsOver } = await import("@/features/subscriptions/server/plan-bills.server");
    const { assertRoomOnline } =
      await import("@/features/subscriptions/server/online-limit.server");
    const [over] = await Promise.all([
      salonPlanIsOver(supabaseAdmin, business.id),
      assertRoomOnline(supabaseAdmin, business.id),
    ]);
    if (over) throw new Error("BUSINESS_CLOSED");
  }

  // Hold duration: business override -> country default -> hardcoded fallback (brief §26).
  let holdMinutes = business.hold_minutes ?? HOLD_DURATION_MINUTES;
  if (business.hold_minutes == null) {
    const { data: country } = await supabaseAdmin
      .from("countries")
      .select("default_hold_minutes")
      .eq("iso_code", business.country_code)
      .maybeSingle();
    if (country?.default_hold_minutes != null) holdMinutes = country.default_hold_minutes;
  }

  const branchId = await branch;

  const startsAt = new Date(params.startsAt);
  const minNoticeMs = (business.min_notice_hours ?? 0) * 3600_000;
  if (startsAt.getTime() < Date.now() + minNoticeMs) throw new Error("MINIMUM_NOTICE_REQUIRED");
  const horizonMs = (business.max_booking_days ?? 60) * 86_400_000;
  if (startsAt.getTime() > Date.now() + horizonMs) throw new Error("BOOKING_HORIZON_EXCEEDED");

  // Resolve candidate staff (either the one explicit choice, or every eligible "any
  // specialist" candidate) BEFORE resolving prices, since price/duration can differ per
  // staff member (custom overrides).
  let candidates: string[];
  const eligible = business.owner_id
    ? await eligibleStaffIds(supabaseAdmin, params.businessId, branchId, params.serviceIds)
    : await requestableStaffIds(supabaseAdmin, {
        businessId: params.businessId,
        name: business.name,
        branchId,
        startsAt,
        timezone: business.timezone,
      });
  if (params.staffId) {
    if (!eligible.includes(params.staffId)) throw new Error("SPECIALIST_UNAVAILABLE");
    candidates = [params.staffId];
  } else if (!business.owner_id) {
    candidates = eligible;
  } else {
    if (!eligible.length) throw new Error("NO_ELIGIBLE_SPECIALIST");
    // Free times are known for one service. Several in a row could run past someone's working
    // hours, so then the person has to be chosen. The booking page only ever sends one.
    if (params.serviceIds.length > 1) throw new Error("SPECIALIST_UNAVAILABLE");
    // Only people who work and are free at that time, the least busy first. The overlap
    // constraint alone would hand the appointment to someone on their day off.
    const day = new Intl.DateTimeFormat("en-CA", {
      timeZone: business.timezone ?? "UTC",
    }).format(startsAt);
    const people = await Promise.all(
      eligible.map(async (staffId) => {
        const { data: slots, error } = await supabaseAdmin.rpc("get_available_slots", {
          _staff_id: staffId,
          _branch_id: branchId,
          _service_id: params.serviceIds[0],
          _day: day,
        });
        if (error) throw new Error(sanitizeDbError(error));
        return { staffId, slots: slots ?? [] };
      }),
    );
    candidates = freeAt(people, startsAt);
  }

  const expiresAt = new Date(Date.now() + holdMinutes * 60_000);
  let lastError: unknown = null;

  for (const staffId of candidates) {
    const lines = await resolveServiceLines(
      supabaseAdmin,
      params.businessId,
      branchId,
      params.serviceIds,
      staffId,
    );
    const totalDuration = lines.reduce((sum, l) => sum + l.durationMinutes, 0);
    const { data: bufferMinutes } = await supabaseAdmin.rpc("resolve_buffer_minutes", {
      _business_id: params.businessId,
      _branch_id: branchId,
      _service_id: lines[0].serviceId,
    });
    const endsAt = new Date(startsAt.getTime() + (totalDuration + (bufferMinutes ?? 0)) * 60_000);
    // A coupon, if any, is resolved and applied at CONFIRM time (confirmCore), not here — the
    // hold is created the instant a time is picked, before the customer has reached the
    // confirmation step where they'd even type a code, and price must be re-validated at
    // confirm regardless of what it was at hold time (a code can expire/exhaust in between).
    const totalPrice = lines.reduce((sum, l) => sum + l.price, 0);

    const { data: inserted, error: insertErr } = await supabaseAdmin
      .from("bookings")
      .insert({
        customer_id: params.actorUserId,
        guest_hold_token: params.guestToken,
        business_id: params.businessId,
        branch_id: branchId,
        service_id: lines[0].serviceId,
        staff_id: staffId,
        starts_at: startsAt.toISOString(),
        ends_at: endsAt.toISOString(),
        status: "held",
        hold_expires_at: expiresAt.toISOString(),
        total_price: totalPrice,
      } as never)
      .select("id, reference")
      .single();

    if (!insertErr) {
      await Promise.all([
        supabaseAdmin.from("booking_items").insert(
          lines.map((l, i) => ({
            booking_id: inserted.id,
            service_id: l.serviceId,
            service_name: l.name,
            service_name_ar: l.nameAr,
            duration_minutes: l.durationMinutes,
            price: l.price,
            currency: business.currency,
            staff_id: staffId,
            business_id: params.businessId,
            sort_order: i,
          })) as never,
        ),
        params.actorUserId &&
          supabaseAdmin.from("admin_audit_log").insert({
            actor_id: params.actorUserId,
            action: "booking.held",
            target_type: "booking",
            target_id: inserted.id,
            business_id: params.businessId,
            details: {
              staffId,
              branchId,
              serviceIds: params.serviceIds,
              startsAt: params.startsAt,
            } as never,
          } as never),
      ]);

      return {
        holdId: inserted.id as string,
        reference: inserted.reference as string,
        staffId,
        branchId,
        expiresAt: expiresAt.toISOString(),
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
        totalPrice,
        currency: business.currency,
        items: lines,
      };
    }

    lastError = insertErr;
    // 23505/23P01 = unique/exclusion violation -> this candidate's slot is taken, try the
    // next one. Any other error is a real failure, not a "try the next candidate" signal.
    const code = (insertErr as { code?: string }).code;
    if (code !== "23505" && code !== "23P01") throw new Error(sanitizeDbError(insertErr));
  }

  await logSecurityEvent(supabaseAdmin, {
    actorId: params.actorUserId,
    action: "booking.slot_unavailable",
    targetType: "booking_hold",
    businessId: params.businessId,
    riskLevel: "low",
    outcome: "denied",
    details: { candidatesTried: candidates.length, lastError: (lastError as Error)?.message },
  });
  throw new Error("SLOT_UNAVAILABLE");
}

type ConfirmParams = {
  holdId: string;
  customerName?: string;
  customerPhone?: string;
  customerEmail?: string;
  couponCode?: string;
  notes?: string | null;
  /** Chosen to pay online: the time stays kept and only the payment makes the appointment. */
  payOnline?: boolean;
  ownerCheck: (hold: { customer_id: string | null; guest_hold_token: string | null }) => boolean;
  actorUserId: string | null;
};

/**
 * Confirms a held slot into a real booking. Re-validates everything — never trusts the hold
 * blindly, and never assumes that because a hold existed a moment ago it's still valid without
 * checking again right now (§ "never assume a hold is still valid"). Called from
 * confirmBookingHold, the one entry point now that every booking requires a signed-in
 * customer account.
 */
export async function confirmCore(supabaseAdmin: Db, params: ConfirmParams) {
  const { data: hold, error: holdErr } = await supabaseAdmin
    .from("bookings")
    .select(
      "id, status, hold_expires_at, customer_id, guest_hold_token, business_id, staff_id, total_price, original_price, created_at",
    )
    .eq("id", params.holdId)
    .maybeSingle();
  if (holdErr) throw new Error(sanitizeDbError(holdErr));
  if (!hold) throw new Error("BOOKING_NOT_FOUND");
  if (!params.ownerCheck(hold)) throw new Error("UNAUTHORIZED_BOOKING");
  if (hold.status === "pending" || hold.status === "confirmed") {
    throw new Error("BOOKING_ALREADY_CONFIRMED");
  }
  if (hold.status !== "held") throw new Error("BOOKING_NOT_FOUND");
  if (!hold.hold_expires_at || new Date(hold.hold_expires_at) <= new Date()) {
    await supabaseAdmin
      .from("bookings")
      .update({ status: "expired" } as never)
      .eq("id", hold.id);
    throw new Error("HOLD_EXPIRED");
  }

  const { data: business } = await supabaseAdmin
    .from("businesses")
    .select("booking_confirmation, owner_id")
    .eq("id", hold.business_id)
    .single();
  // A salon that has not joined never agreed to anything: it is always asked first.
  const finalStatus =
    business?.owner_id && business.booking_confirmation === "automatic" ? "confirmed" : "pending";

  // Looked up again now, never taken from what the page showed. A code that stopped working stops
  // the booking too, so nobody is charged another price than the one they agreed to. The last word
  // is `claim_coupon` in the database, which lets simultaneous requests through one by one.
  // Someone going back from paying confirms again: always from the price before any discount.
  const basePrice = Number(hold.original_price ?? hold.total_price);
  let finalPrice = basePrice;
  let originalPrice: number | null = null;
  let discountAmount = 0;
  let promotionId: string | null = null;
  if (params.couponCode) {
    const { findCoupon } = await import("@/features/coupons/server/coupons.server");
    const coupon = await findCoupon(supabaseAdmin, hold.id, params.couponCode);
    if (!coupon) throw new Error("COUPON_UNKNOWN");
    if (coupon.problem) throw new Error(coupon.problem);
    if (coupon.staffId && coupon.staffId !== hold.staff_id) throw new Error("COUPON_OTHER_PERSON");
    if (basePrice < coupon.minAmount) throw new Error("COUPON_MIN_AMOUNT");
    originalPrice = basePrice;
    discountAmount = discountOf(coupon, basePrice);
    finalPrice = basePrice - discountAmount;
    promotionId = coupon.id;
  }
  // Nothing left to pay means nothing to wait for.
  const payFirst = params.payOnline === true && finalPrice > 0;
  // Too many cancelled or missed: only the deposit makes the appointment. A coupon that pays for
  // everything leaves nothing to ask, but a price nobody knows does not.
  if (!payFirst && (finalPrice > 0 || basePrice === 0) && (await depositFor(supabaseAdmin, hold)))
    throw new Error("BOOKING_DEPOSIT_NEEDED");

  // The WHERE clause (status='held' AND hold_expires_at > now()) is the actual
  // concurrency-safe re-check, not the SELECT above — the SELECT is only for a friendly
  // error message. If two confirm calls raced for the same hold, only one UPDATE matches.
  // The same goes for the price: a coupon can move the hold to someone else at another price in
  // between, and then nothing matches.
  let confirming = supabaseAdmin
    .from("bookings")
    .update({
      ...(payFirst
        ? { hold_expires_at: payingUntil(hold.created_at).toISOString() }
        : { status: finalStatus, hold_expires_at: null }),
      total_price: finalPrice,
      original_price: originalPrice,
      discount_amount: discountAmount,
      promotion_id: promotionId,
      customer_name: params.customerName ?? null,
      customer_phone: params.customerPhone ?? null,
      customer_email: params.customerEmail ?? null,
      notes: params.notes ?? null,
      updated_at: new Date().toISOString(),
    } as never)
    .eq("id", hold.id)
    .eq("status", "held")
    .eq("total_price", hold.total_price)
    .gt("hold_expires_at", new Date().toISOString());
  confirming = hold.staff_id
    ? confirming.eq("staff_id", hold.staff_id)
    : confirming.is("staff_id", null);
  const { data: updated, error: updateErr } = await confirming
    .select("id, reference, starts_at, ends_at, status, total_price")
    .single();
  // The database refuses a booking over the limits (see enforce_booking_limits).
  const limit = updateErr?.message.match(/BOOKING_LIMIT_[A-Z]+/)?.[0];
  if (limit) throw new Error(limit);
  const couponProblem = couponProblemIn(updateErr?.message);
  if (couponProblem) throw new Error(couponProblem);
  if (updateErr || !updated) throw new Error("HOLD_EXPIRED");
  if (payFirst) return updated;

  if (params.actorUserId) {
    await supabaseAdmin.from("admin_audit_log").insert({
      actor_id: params.actorUserId,
      action: "booking.confirmed",
      target_type: "booking",
      target_id: hold.id,
      business_id: hold.business_id,
      details: { finalStatus } as never,
    } as never);
  }

  if (business && !business.owner_id) {
    const { tellDallty } = await import("@/features/booking/server/salon-request.server");
    await tellDallty(supabaseAdmin, hold.id, "request_new");
  }

  return updated;
}
