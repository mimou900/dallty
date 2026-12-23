import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sanitizeDbError } from "@/lib/server/db-error.server";
import { activateBusinessReferralCore } from "@/features/subscriptions/server/business-referral.server";

/**
 * Project 12 Phase 5: business referrals (brief §46) — distinct from affiliates (§42): a
 * business refers another business once, for a one-off Dallty-balance credit, not an
 * ongoing per-person commission relationship. Confirmed genuinely zero before this project.
 * Same Project-13 boundary as affiliate conversion: "becomes a paying subscriber" isn't a
 * real signal yet, so activation is Super-Admin-callable now with a documented hook for a
 * real subscription-payment-success handler to call later.
 */

function generateReferralCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 8; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

/** Owner gets (or creates, first call) their business's referral code. */
export const getOrCreateBusinessReferralCode = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ businessId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: owns } = await supabaseAdmin.rpc("owns_business", {
      _user_id: context.userId,
      _salon_id: data.businessId,
    });
    if (!owns) throw new Error("NOT_AUTHORIZED");

    const { data: existing } = await supabaseAdmin
      .from("business_referrals")
      .select("id, referral_code")
      .eq("referring_business_id", data.businessId)
      .is("referred_business_id", null)
      .maybeSingle();
    if (existing) return existing;

    for (let attempt = 0; attempt < 5; attempt++) {
      const code = generateReferralCode();
      const { data: created, error } = await supabaseAdmin
        .from("business_referrals")
        .insert({ referring_business_id: data.businessId, referral_code: code } as never)
        .select("id, referral_code")
        .single();
      if (!error) return created;
      if ((error as { code?: string }).code !== "23505") throw new Error(sanitizeDbError(error));
    }
    throw new Error("Could not generate a unique referral code — try again");
  });

const claimInput = z.object({
  referralCode: z.string().trim().min(1).max(20),
  businessId: z.string().uuid(),
});

/** Attributes a newly-created business to whichever other business referred it. */
export const claimBusinessReferral = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => claimInput.parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: owns } = await supabaseAdmin.rpc("owns_business", {
      _user_id: context.userId,
      _salon_id: data.businessId,
    });
    if (!owns) throw new Error("NOT_AUTHORIZED");

    const { data: pending, error: findErr } = await supabaseAdmin
      .from("business_referrals")
      .select("id, referring_business_id")
      .eq("referral_code", data.referralCode.toUpperCase())
      .is("referred_business_id", null)
      .maybeSingle();
    if (findErr) throw new Error(sanitizeDbError(findErr));
    if (!pending) throw new Error("INVALID_REFERRAL_CODE");
    if (pending.referring_business_id === data.businessId) {
      throw new Error("CANNOT_REFER_YOURSELF");
    }

    const { error } = await supabaseAdmin
      .from("business_referrals")
      .update({ referred_business_id: data.businessId } as never)
      .eq("id", pending.id)
      .is("referred_business_id", null);
    if (error) throw new Error(sanitizeDbError(error));
    return { ok: true };
  });

const activateInput = z.object({
  referralId: z.string().uuid(),
  rewardAmount: z.number().positive(),
  currency: z.string().length(3),
});

/** Super-Admin-facing manual trigger — wraps the shared core above with the auth gate. */
export const activateBusinessReferral = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => activateInput.parse(input))
  .handler(async ({ data, context }) => {
    const { assertSuperAdmin } = await import("@/features/platform/server/platform.server");
    await assertSuperAdmin(context);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    return activateBusinessReferralCore(supabaseAdmin, { ...data, actorId: context.userId });
  });
