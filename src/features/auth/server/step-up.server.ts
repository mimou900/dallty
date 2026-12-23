import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";

type AnySupabase = SupabaseClient<Database>;

/** Does this user's role require an OTP step-up on login, per the global + per-role policy? */
export async function isStepUpRequired(
  supabaseAdmin: AnySupabase,
  userId: string,
): Promise<boolean> {
  const { data: settings } = await supabaseAdmin
    .from("auth_settings")
    .select("otp_master_enabled")
    .eq("id", true)
    .single();
  if (!settings?.otp_master_enabled) return false;

  const { data: roleRows } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId);
  const roles = (roleRows ?? []).map((r) => r.role);
  if (!roles.length) return false;

  const { data: policies } = await supabaseAdmin
    .from("auth_role_policies")
    .select("otp_enabled")
    .in("role", roles);

  return (policies ?? []).some((p) => p.otp_enabled);
}

/** True when this session itself was opened with a one-time code (SMS or email). */
function signedInWithCode(amr: unknown) {
  return (
    Array.isArray(amr) &&
    amr.some((m) => m === "otp" || (m as { method?: string })?.method === "otp")
  );
}

async function isAdminAccount(supabaseAdmin: AnySupabase, userId: string) {
  const { data, error } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .in("role", ["admin", "super_admin"]);
  // Unknown counts as admin: the extra check is only ever skipped when it is safe.
  return Boolean(error) || (data ?? []).length > 0;
}

/**
 * Salon owners who sign in with a one-time code already did the check, and a
 * phone-only account has no email to receive a second one: callers on the salon
 * side pass the session's `amr` claim for that. Never applies to admins.
 *
 * Throws unless the caller's current session has completed OTP step-up (or their role
 * doesn't require it). This is the server-side backstop for what was previously only a
 * client-side redirect — see the migration comment on auth_step_up_sessions for context.
 * `sessionId` comes from the caller's JWT (`context.claims.session_id`, always present on a
 * Supabase Auth token) — never trust a client-supplied session identifier here.
 */
export async function assertStepUpComplete(
  supabaseAdmin: AnySupabase,
  userId: string,
  sessionId: string | undefined,
  amr?: unknown,
) {
  if (!(await isStepUpRequired(supabaseAdmin, userId))) return;
  if (signedInWithCode(amr) && !(await isAdminAccount(supabaseAdmin, userId))) return;

  if (!sessionId) {
    throw new Error("Security verification required — complete the OTP check at /verify-otp");
  }

  const { data } = await supabaseAdmin
    .from("auth_step_up_sessions")
    .select("session_id")
    .eq("session_id", sessionId)
    .eq("user_id", userId)
    .maybeSingle();

  if (!data) {
    throw new Error("Security verification required — complete the OTP check at /verify-otp");
  }
}
