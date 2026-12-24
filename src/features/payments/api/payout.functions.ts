import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sanitizeDbError } from "@/lib/server/db-error.server";
import type { Db } from "@/integrations/supabase/db";
import { deductionOf, type Deduction } from "@/features/payments/deduction";

/**
 * Project 12 Phase 1: staff payout recording. staff_payouts (Project 06) has existed since
 * with zero consumers — staff_earning accrues into the staff_payable ledger account
 * (markCashPayment) but nothing ever turned that accrual into an actual paid-out event. This
 * closes that gap with a real "how much is still owed" calculation and a two-step create ->
 * settle flow so a payout never posts to the ledger before it's actually confirmed paid.
 */

/** By person. Empty while nothing is taken off anyone's pay. */
async function readDeductions(db: Db, businessId: string): Promise<Map<string, Deduction>> {
  const { notThereYet } = await import("@/features/payments/server/money-settings.server");
  const { data, error } = await db
    .from("staff_deductions")
    .select("staff_id, fixed_amount, percentage")
    .eq("business_id", businessId);
  if (error && !notThereYet(error)) throw new Error(sanitizeDbError(error));
  return new Map((data ?? []).map((row) => [row.staff_id, row]));
}

/**
 * What was earned and not given yet. Read to the end: the database answers at most a thousand rows
 * at a time, and a busy salon has more. A payout that was only started has given nothing.
 */
async function unpaidEarnings(db: Db, businessId: string, staffIds: string[]) {
  const PAGE = 1000;
  const earnings: { id: string; amount: number; account_ref: string }[] = [];
  const given = new Set<string>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("ledger_transactions")
      .select("id, amount, account_ref")
      .eq("account_type", "staff_payable")
      .eq("direction", "credit")
      .eq("type", "staff_earning")
      .eq("business_id", businessId)
      .in("account_ref", staffIds)
      .order("id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(sanitizeDbError(error));
    earnings.push(...(data as typeof earnings));
    if (data.length < PAGE) break;
  }
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db
      .from("staff_payout_items")
      .select("ledger_transaction_id, payout:staff_payouts!inner(status, business_id, staff_id)")
      .eq("payout.business_id", businessId)
      .in("payout.staff_id", staffIds)
      .in("payout.status", ["available", "processing", "paid"])
      .order("ledger_transaction_id")
      .range(from, from + PAGE - 1);
    if (error) throw new Error(sanitizeDbError(error));
    for (const row of data) given.add(row.ledger_transaction_id);
    if (data.length < PAGE) break;
  }
  return earnings.filter((one) => !given.has(one.id));
}

const createPayoutInput = z.object({
  businessId: z.string().uuid(),
  staffId: z.string().uuid(),
  periodStart: z.string().date(),
  periodEnd: z.string().date(),
  methodCode: z.string().optional(),
  idempotencyKey: z.string().max(100).optional(),
});

/**
 * Computes what a specialist is still owed (staff_earning credits to staff_payable not yet
 * covered by a non-cancelled payout — brief §40: "calculated from ledger events", never a
 * mutable running total) and creates a payout row locking those exact ledger rows in via
 * staff_payout_items, so the same earning can never be double-paid across concurrent/retried
 * payout runs. Does NOT post to the ledger yet — that happens only once the payout is
 * confirmed paid (settleStaffPayout), so a cancelled/failed payout never leaves a phantom
 * ledger entry to reverse.
 */
export const createStaffPayout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => createPayoutInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { hasPermission } = await import("@/lib/server/permissions.server");
    const { withIdempotency } = await import("@/lib/server/idempotency.server");

    const [{ data: owns }, permitted] = await Promise.all([
      supabaseAdmin.rpc("owns_business", {
        _user_id: context.userId,
        _salon_id: data.businessId,
      }),
      hasPermission(context, data.businessId, "finance.manage_payouts"),
    ]);
    if (!owns && !permitted) throw new Error("NOT_AUTHORIZED");

    return withIdempotency(
      supabaseAdmin,
      {
        actorId: context.userId,
        operation: "create_staff_payout",
        key: data.idempotencyKey ?? `${data.staffId}:${data.periodStart}:${data.periodEnd}`,
      },
      async () => {
        // Someone else's employee: their earnings are not this salon's to pay out.
        const { data: person } = await supabaseAdmin
          .from("staff")
          .select("id")
          .eq("id", data.staffId)
          .eq("business_id", data.businessId)
          .maybeSingle();
        if (!person) throw new Error("NOT_AUTHORIZED");

        const { data: business } = await supabaseAdmin
          .from("businesses")
          .select("currency")
          .eq("id", data.businessId)
          .single();

        // One that was started and never finished gives its earnings back first.
        const { data: left } = await supabaseAdmin
          .from("staff_payouts")
          .update({ status: "cancelled" } as never)
          .eq("staff_id", data.staffId)
          .eq("business_id", data.businessId)
          .eq("status", "pending")
          .lt("created_at", new Date(Date.now() - 600_000).toISOString())
          .select("id");
        if (left?.length)
          await supabaseAdmin
            .from("staff_payout_items")
            .delete()
            .in(
              "payout_id",
              left.map((one) => one.id),
            );

        // Everything still owed, whatever the period: a payout sweeps up all of it.
        const uncovered = await unpaidEarnings(supabaseAdmin, data.businessId, [data.staffId]);
        const total = uncovered.reduce((sum, e) => sum + Number(e.amount), 0);
        if (total <= 0) throw new Error("NOTHING_TO_PAY_OUT");
        const rules = await readDeductions(supabaseAdmin, data.businessId);
        const deduction = deductionOf(total, rules.get(data.staffId) ?? null);

        const { data: payout, error: payoutErr } = await supabaseAdmin
          .from("staff_payouts")
          .insert({
            staff_id: data.staffId,
            business_id: data.businessId,
            amount: total - deduction,
            ...(deduction > 0 && { deduction }),
            currency: business?.currency ?? "DZD",
            period_start: data.periodStart,
            period_end: data.periodEnd,
            method_code: data.methodCode ?? null,
            status: "pending",
            actor_id: context.userId,
          } as never)
          .select("id")
          .single();
        if (payoutErr) throw new Error(sanitizeDbError(payoutErr));

        const { error: itemsErr } = await supabaseAdmin.from("staff_payout_items").insert(
          uncovered.map((e) => ({
            payout_id: payout.id,
            ledger_transaction_id: e.id,
            amount: e.amount,
          })) as never,
        );
        if (itemsErr) {
          // Another payout already holds these earnings: this one covers nothing and must not stay.
          await supabaseAdmin.from("staff_payouts").delete().eq("id", payout.id);
          throw new Error(sanitizeDbError(itemsErr));
        }

        await supabaseAdmin.from("admin_audit_log").insert({
          actor_id: context.userId,
          action: "payout.staff_created",
          target_type: "staff_payout",
          target_id: payout.id,
          business_id: data.businessId,
          details: { staffId: data.staffId, amount: total - deduction, deduction } as never,
        } as never);

        return {
          payoutId: payout.id as string,
          amount: total - deduction,
          itemCount: uncovered.length,
        };
      },
    );
  });

/** States a payout can still leave. Paid, failed and cancelled are final. */
const LIVE = ["pending", "available", "processing"] as const;

const settlePayoutInput = z.object({
  payoutId: z.string().uuid(),
  status: z.enum(["processing", "paid", "failed", "cancelled"]),
  reference: z.string().max(200).optional(),
});

/**
 * Transitions a payout's status. Only the move to 'paid' posts to the ledger — a real
 * debit against staff_payable (what's owed shrinks) balanced by a credit to external_cash
 * (money actually left the business), type 'staff_payout'. Moving to 'failed'/'cancelled'
 * releases the locked earnings (deletes this payout's staff_payout_items) so they become
 * payable again in a future run, since no ledger effect ever happened for them. Idempotent
 * on the 'paid' transition via withIdempotency AND a `.eq("status", "pending")` guard, so a
 * retried/double-clicked confirmation can never post the ledger entry twice (brief §41).
 */
export const settleStaffPayout = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => settlePayoutInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { hasPermission } = await import("@/lib/server/permissions.server");
    const { withIdempotency } = await import("@/lib/server/idempotency.server");
    const { postLedgerGroup } = await import("@/features/payments/server/ledger.server");

    const { data: payout, error: payoutErr } = await supabaseAdmin
      .from("staff_payouts")
      .select("*")
      .eq("id", data.payoutId)
      .maybeSingle();
    if (payoutErr) throw new Error(sanitizeDbError(payoutErr));
    if (!payout) throw new Error("PAYOUT_NOT_FOUND");

    const [{ data: owns }, permitted] = await Promise.all([
      supabaseAdmin.rpc("owns_business", {
        _user_id: context.userId,
        _salon_id: payout.business_id,
      }),
      hasPermission(context, payout.business_id, "finance.manage_payouts"),
    ]);
    if (!owns && !permitted) throw new Error("NOT_AUTHORIZED");

    if (data.status === "failed" || data.status === "cancelled") {
      // Its state first: earnings are only given back once nobody can mark it paid any more.
      const { data: closed, error } = await supabaseAdmin
        .from("staff_payouts")
        .update({ status: data.status, reference: data.reference ?? null } as never)
        .eq("id", payout.id)
        .in("status", [...LIVE])
        .select("id")
        .maybeSingle();
      if (error) throw new Error(sanitizeDbError(error));
      if (!closed) throw new Error("PAYOUT_CLOSED");
      const { error: freeError } = await supabaseAdmin
        .from("staff_payout_items")
        .delete()
        .eq("payout_id", payout.id);
      if (freeError) throw new Error(sanitizeDbError(freeError));
      await supabaseAdmin.from("admin_audit_log").insert({
        actor_id: context.userId,
        action: `payout.staff_${data.status}`,
        target_type: "staff_payout",
        target_id: payout.id,
        business_id: payout.business_id,
      } as never);
      return { ok: true };
    }

    if (data.status === "processing") {
      const { data: moved, error } = await supabaseAdmin
        .from("staff_payouts")
        .update({ status: "processing", reference: data.reference ?? null } as never)
        .eq("id", payout.id)
        .in("status", [...LIVE])
        .select("id")
        .maybeSingle();
      if (error) throw new Error(sanitizeDbError(error));
      if (!moved) throw new Error("PAYOUT_CLOSED");
      return { ok: true };
    }

    // status === "paid" — the only transition that touches the ledger.
    return withIdempotency(
      supabaseAdmin,
      { actorId: context.userId, operation: "settle_staff_payout_paid", key: payout.id },
      async () => {
        // The earnings are written all at once or not at all, so one is enough to know.
        const { data: covered, error: coveredError } = await supabaseAdmin
          .from("staff_payout_items")
          .select("id")
          .eq("payout_id", payout.id)
          .limit(1);
        if (coveredError) throw new Error(sanitizeDbError(coveredError));
        if (!covered.length) throw new Error("PAYOUT_CLOSED");
        const { data: updated, error: updateErr } = await supabaseAdmin
          .from("staff_payouts")
          .update({
            status: "paid",
            paid_at: new Date().toISOString(),
            reference: data.reference ?? null,
          } as never)
          .eq("id", payout.id)
          // Never one that was given up: its earnings are owed again.
          .in("status", [...LIVE])
          .select("id")
          .maybeSingle();
        if (updateErr) throw new Error(sanitizeDbError(updateErr));
        if (!updated) {
          if (payout.status === "paid") return { ok: true, alreadyPaid: true };
          throw new Error("PAYOUT_CLOSED");
        }

        // What was taken off goes back to the salon, so nobody still owes it.
        const deduction = Number(payout.deduction ?? 0);
        await postLedgerGroup(supabaseAdmin, {
          postings: [
            {
              accountType: "staff_payable",
              accountRef: payout.staff_id,
              direction: "debit",
              amount: Number(payout.amount) + deduction,
              type: "staff_payout",
            },
            {
              accountType: "business_balance",
              accountRef: payout.business_id,
              direction: "credit",
              amount: deduction,
              type: "staff_deduction",
            },
            {
              accountType: "external_cash",
              accountRef: payout.business_id,
              direction: "credit",
              amount: Number(payout.amount),
              type: "staff_payout",
            },
          ],
          currency: payout.currency,
          businessId: payout.business_id,
          actorId: context.userId,
          reason: `staff_payout:${payout.id}`,
        });

        await supabaseAdmin.from("admin_audit_log").insert({
          actor_id: context.userId,
          action: "payout.staff_paid",
          target_type: "staff_payout",
          target_id: payout.id,
          business_id: payout.business_id,
          details: { amount: payout.amount } as never,
        } as never);

        return { ok: true };
      },
    );
  });

/** What a specialist is currently owed — the same uncovered-earnings calculation createStaffPayout uses, read-only. */
export const getStaffOwedAmount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z.object({ businessId: z.string().uuid(), staffId: z.string().uuid() }).parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { myBusinessRole } = await import("@/lib/server/permissions.server");

    const [{ data: staffRow }, role] = await Promise.all([
      supabaseAdmin
        .from("staff")
        .select("id, user_id")
        .eq("id", data.staffId)
        .eq("business_id", data.businessId)
        .maybeSingle(),
      myBusinessRole(context, data.businessId),
    ]);
    const isSelf = staffRow?.user_id === context.userId;
    // has_permission() doesn't distinguish scope (a 'self' grant reads the same as
    // 'business'/'global'), so scope is checked here in application code instead: a
    // business/global-scoped grant (or the owner column) allows any staffId, but a
    // 'self'-scoped grant (e.g. a specialist's own finance.view_staff_payouts) may only
    // ever satisfy a lookup of the caller's own staff row — never someone else's.
    const grant = role?.permissions.find((p) => p.key === "finance.view_staff_payouts");
    const businessWideAllowed = role?.isOwnerColumn || (grant && grant.scope !== "self");
    if (!businessWideAllowed && !(isSelf && grant)) throw new Error("NOT_AUTHORIZED");

    const uncovered = await unpaidEarnings(supabaseAdmin, data.businessId, [data.staffId]);
    return { owed: uncovered.reduce((sum, e) => sum + Number(e.amount), 0) };
  });

/** Every business staff member's owed amount in one query — the dashboard's payout list. */
export const listStaffOwedAmounts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ businessId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { myBusinessRole } = await import("@/lib/server/permissions.server");

    // Bulk, business-wide list — there is no single "self" this could ever mean, so
    // (unlike getStaffOwedAmount) a 'self'-scoped grant may never satisfy this check, only
    // a real business/global-scoped grant or the owner column. See getStaffOwedAmount's
    // comment for why has_permission()'s boolean result can't be trusted for this alone.
    const role = await myBusinessRole(context, data.businessId);
    const grant = role?.permissions.find((p) => p.key === "finance.view_staff_payouts");
    const businessWideAllowed = role?.isOwnerColumn || (grant && grant.scope !== "self");
    if (!businessWideAllowed) throw new Error("NOT_AUTHORIZED");

    const { data: staffRows, error: staffErr } = await supabaseAdmin
      .from("staff")
      .select("id, full_name")
      .eq("business_id", data.businessId)
      .eq("is_active", true);
    if (staffErr) throw new Error(sanitizeDbError(staffErr));
    const staffIds = (staffRows ?? []).map((s) => s.id);
    if (!staffIds.length) return [];

    const owedByStaff = new Map<string, number>();
    for (const e of await unpaidEarnings(supabaseAdmin, data.businessId, staffIds))
      owedByStaff.set(e.account_ref, (owedByStaff.get(e.account_ref) ?? 0) + Number(e.amount));

    const rules = await readDeductions(supabaseAdmin, data.businessId);
    return (staffRows ?? [])
      .map((s) => {
        const owed = owedByStaff.get(s.id) ?? 0;
        const deduction = deductionOf(owed, rules.get(s.id) ?? null);
        return { staffId: s.id, fullName: s.full_name, owed, deduction, pay: owed - deduction };
      })
      .filter((s) => s.owed > 0.005)
      .sort((a, b) => b.owed - a.owed);
  });
