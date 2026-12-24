import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Db } from "@/integrations/supabase/db";
import { sanitizeDbError } from "@/lib/server/db-error.server";

const salonInput = z.object({ businessId: z.string().uuid() });

/** Only the owner. A manager runs the salon, but does not choose where its money goes. */
async function assertOwner(db: Db, userId: string, businessId: string) {
  const { data } = await db
    .from("businesses")
    .select("name, business_email")
    .eq("id", businessId)
    .eq("owner_id", userId)
    .maybeSingle();
  if (!data) throw new Error("NOT_AUTHORIZED");
  return data;
}

/** What Dallty holds for the salon, where it is sent and what was sent before. */
export const getSalonMoney = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => salonInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { readSalonMoney } = await import("@/features/payments/server/salon-money.server");
    await assertOwner(supabaseAdmin, context.userId, data.businessId);
    const money = await readSalonMoney(supabaseAdmin, data.businessId);
    if (!money) return null;
    const [account, payouts, settings] = await Promise.all([
      supabaseAdmin
        .from("salon_bank_accounts")
        .select("first_name, last_name, rib")
        .eq("business_id", data.businessId)
        .maybeSingle(),
      supabaseAdmin
        .from("salon_payouts")
        .select("id, amount, status, created_at, paid_at")
        .eq("business_id", data.businessId)
        .neq("status", "cancelled")
        .order("created_at", { ascending: false })
        .limit(5),
      supabaseAdmin.from("money_settings").select("minimum_payout").maybeSingle(),
    ]);
    const error = account.error ?? payouts.error ?? settings.error;
    if (error) throw new Error(sanitizeDbError(error));
    return {
      ...money,
      minimum: Number(settings.data?.minimum_payout ?? 0),
      // Never the whole number: enough for the owner to know which account it is.
      account: account.data && {
        name: `${account.data.first_name} ${account.data.last_name}`,
        end: account.data.rib.slice(-4),
      },
      payouts: payouts.data ?? [],
    };
  });

export const saveBankAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    salonInput
      .extend({
        firstName: z.string().trim().min(2).max(60),
        lastName: z.string().trim().min(2).max(60),
        /** Bank or CCP: always 20 digits in Algeria. */
        rib: z.string().regex(/^\d{20}$/),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
    const { logSecurityEvent } = await import("@/lib/server/security-event.server");
    const { requestLang } = await import("@/features/notifications/email-templates/lang.server");
    const { sendEmail } = await import("@/features/notifications/email-templates/send-email");

    const salon = await assertOwner(supabaseAdmin, context.userId, data.businessId);
    // Where the salon's money goes: the one change a stranger would make first.
    const { assertStepUpComplete } = await import("@/features/auth/server/step-up.server");
    await assertStepUpComplete(
      supabaseAdmin,
      context.userId,
      context.claims.session_id,
      context.claims.amr,
    );
    await assertRateLimit(supabaseAdmin, `bank_account:${data.businessId}`, 5, 60);
    const { data: details } = await supabaseAdmin
      .from("businesses")
      .select("phone, address, city")
      .eq("id", data.businessId)
      .single();
    const { error } = await supabaseAdmin.from("salon_bank_accounts").upsert({
      business_id: data.businessId,
      first_name: data.firstName,
      last_name: data.lastName,
      rib: data.rib,
      phone: details?.phone ?? "",
      address: [details?.address, details?.city].filter(Boolean).join(", ") || "Algérie",
      contact_ref: null,
      updated_by: context.userId,
      updated_at: new Date().toISOString(),
    });
    if (error) throw new Error(sanitizeDbError(error));

    // Someone who got into the account would change this first, so the owner always hears of it.
    await logSecurityEvent(supabaseAdmin, {
      actorId: context.userId,
      action: "salon.bank_account_changed",
      targetType: "business",
      targetId: data.businessId,
      businessId: data.businessId,
      riskLevel: "high",
      outcome: "allowed",
    });
    const to = typeof context.claims.email === "string" ? context.claims.email : null;
    const vars = { business: salon.name, detail: `•••• ${data.rib.slice(-4)}` };
    for (const address of new Set([to, salon.business_email])) {
      if (!address) continue;
      await sendEmail(address, {
        key: "changed_bank",
        lang: requestLang(),
        vars,
        ctaUrl: "/admin/reports",
      }).catch(() => {});
    }
    return { ok: true };
  });

/** How each person is paid: their part of every service, and what is taken off each payout. */
export const listTeamPay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => salonInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { notThereYet } = await import("@/features/payments/server/money-settings.server");
    await assertOwner(supabaseAdmin, context.userId, data.businessId);
    const [team, rules, deductions] = await Promise.all([
      supabaseAdmin
        .from("staff")
        .select("id, full_name")
        .eq("business_id", data.businessId)
        .eq("is_active", true)
        .is("deleted_at", null)
        .order("full_name"),
      supabaseAdmin
        .from("staff_payout_rules")
        .select("staff_id, fixed_amount, percentage")
        .eq("business_id", data.businessId)
        .eq("active", true)
        .is("service_id", null),
      supabaseAdmin
        .from("staff_deductions")
        .select("staff_id, fixed_amount, percentage")
        .eq("business_id", data.businessId),
    ]);
    if (notThereYet(deductions.error)) return null;
    const error = team.error ?? rules.error ?? deductions.error;
    if (error) throw new Error(sanitizeDbError(error));
    type Row = { staff_id: string | null; fixed_amount: number | null; percentage: number | null };
    const of = (rows: Row[] | null, id: string) => {
      const row = rows?.find((r) => r.staff_id === id);
      if (!row) return null;
      return row.percentage !== null
        ? ({ kind: "percent", value: Number(row.percentage) } as const)
        : ({ kind: "dinars", value: Number(row.fixed_amount) } as const);
    };
    return (team.data ?? []).map((person) => ({
      staffId: person.id,
      name: person.full_name,
      share: of(rules.data, person.id),
      deduction: of(deductions.data, person.id),
    }));
  });

const amount = z
  .object({ kind: z.enum(["percent", "dinars"]), value: z.number().positive().max(1_000_000) })
  .refine((a) => a.kind === "dinars" || a.value <= 100)
  .nullable();

export type PayAmount = z.infer<typeof amount>;

export const saveTeamPay = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    salonInput
      .extend({ staffId: z.string().uuid(), share: amount, deduction: amount })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await assertOwner(supabaseAdmin, context.userId, data.businessId);
    const { data: person } = await supabaseAdmin
      .from("staff")
      .select("id")
      .eq("id", data.staffId)
      .eq("business_id", data.businessId)
      .maybeSingle();
    if (!person) throw new Error("NOT_AUTHORIZED");
    const columns = (value: NonNullable<PayAmount>) => ({
      fixed_amount: value.kind === "dinars" ? value.value : null,
      percentage: value.kind === "percent" ? value.value : null,
    });

    // The old rule stays, switched off: what was already earned was counted with it.
    const { error: offError } = await supabaseAdmin
      .from("staff_payout_rules")
      .update({ active: false })
      .eq("business_id", data.businessId)
      .eq("staff_id", data.staffId)
      .is("service_id", null)
      .eq("active", true);
    if (offError) throw new Error(sanitizeDbError(offError));
    if (data.share) {
      const { error } = await supabaseAdmin.from("staff_payout_rules").insert({
        business_id: data.businessId,
        staff_id: data.staffId,
        ...columns(data.share),
      });
      if (error) throw new Error(sanitizeDbError(error));
    }

    const { error } = data.deduction
      ? await supabaseAdmin.from("staff_deductions").upsert({
          staff_id: data.staffId,
          business_id: data.businessId,
          ...columns(data.deduction),
          updated_at: new Date().toISOString(),
        })
      : await supabaseAdmin.from("staff_deductions").delete().eq("staff_id", data.staffId);
    if (error) throw new Error(sanitizeDbError(error));
    return { ok: true };
  });
