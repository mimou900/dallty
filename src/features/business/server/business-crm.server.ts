import type { Db } from "@/integrations/supabase/db";

type AuthedContext = {
  supabase: Db;
  userId: string;
  claims: { session_id?: string; amr?: unknown };
};

/**
 * Throws unless the caller owns the business (or is a platform admin). This is the single
 * ownership check every business-scoped server function funnels through — see
 * staff-access.server.ts's assertManagesSalon, which delegates here rather than
 * duplicating the logic.
 *
 * `identity: true` is for the few actions that would hurt in the wrong hands: someone's access,
 * the salon's address on Dallty, where its money goes. Those also need the emailed code, once per
 * sign-in (the page asks by itself, see features/auth/identity.ts). Everyday work never does.
 * Platform admins always need it: they reach every salon.
 */
export async function assertCanManageBusiness(
  context: AuthedContext,
  businessId: string,
  { identity = false }: { identity?: boolean } = {},
) {
  const { supabase, userId } = context;
  const [{ data: owns }, { data: isAdmin }] = await Promise.all([
    // owns_business's parameter is still named _salon_id (see the
    // business-rename plan's Task 3 correction note — Postgres won't let
    // CREATE OR REPLACE rename it without a risky DROP+CREATE against 41
    // live policy dependencies).
    supabase.rpc("owns_business", { _user_id: userId, _salon_id: businessId }),
    supabase.rpc("is_platform_admin", { _user_id: userId }),
  ]);
  if (!owns && !isAdmin) {
    const { logSecurityEvent } = await import("@/lib/server/security-event.server");
    const { adminClient } = await import("@/features/platform/server/platform.server");
    await logSecurityEvent(await adminClient(), {
      actorId: userId,
      action: "security.bola_attempt",
      targetType: "business",
      targetId: businessId,
      riskLevel: "high",
      outcome: "denied",
    });
    throw new Error("Forbidden: you do not manage this business");
  }

  if (owns && !identity) return;
  const { assertStepUpComplete } = await import("@/features/auth/server/step-up.server");
  const { adminClient } = await import("@/features/platform/server/platform.server");
  await assertStepUpComplete(
    await adminClient(),
    userId,
    context.claims.session_id,
    context.claims.amr,
  );
}
