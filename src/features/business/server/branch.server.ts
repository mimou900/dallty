import type { Db } from "@/integrations/supabase/db";
import { sanitizeDbError } from "@/lib/server/db-error.server";

/**
 * Resolves a business's main branch id. Every business always has exactly one (auto-created
 * by the `businesses_create_main_branch` trigger on insert — see
 * 20260818020000_branch_aware_schema_foundation.sql), so this should never return null for a
 * real business id.
 *
 * Minimal placeholder used by call sites not yet rewired onto real branch selection (Project
 * 09 Phase 2/3/6 will replace these call sites with actual branch-aware resolution — this
 * function exists only so the not-yet-rewired ones keep working correctly in the meantime,
 * rather than leaving `branch_id` unset).
 */
export async function resolveMainBranchId(supabaseAdmin: Db, businessId: string): Promise<string> {
  const { data, error } = await supabaseAdmin
    .from("business_branches")
    .select("id")
    .eq("business_id", businessId)
    .eq("is_main", true)
    .single();
  if (error || !data) throw new Error("BRANCH_NOT_FOUND");
  return data.id;
}

/** Replaces the weekly opening hours of the salon's main branch. A closed day has no row. */
export async function saveOpeningHours(
  supabaseAdmin: Db,
  businessId: string,
  week: { weekday: number; is_closed: boolean; opens_at: string; closes_at: string }[],
) {
  const branchId = await resolveMainBranchId(supabaseAdmin, businessId);
  const { error: clearError } = await supabaseAdmin
    .from("branch_hours")
    .delete()
    .eq("branch_id", branchId);
  if (clearError) throw new Error(sanitizeDbError(clearError));
  const open = week
    .filter((day) => !day.is_closed)
    .map(({ weekday, opens_at, closes_at }) => ({
      branch_id: branchId,
      weekday,
      opens_at,
      closes_at,
    }));
  if (!open.length) return;
  const { error } = await supabaseAdmin.from("branch_hours").insert(open);
  if (error) throw new Error(sanitizeDbError(error));
}

/** Resolves a staff member's primary branch, falling back to their business's main branch. */
export async function resolveStaffPrimaryBranchId(
  supabaseAdmin: Db,
  staffId: string,
  businessId: string,
): Promise<string> {
  const { data } = await supabaseAdmin
    .from("staff_branches")
    .select("branch_id")
    .eq("staff_id", staffId)
    .eq("is_primary", true)
    .maybeSingle();
  if (data?.branch_id) return data.branch_id;
  return resolveMainBranchId(supabaseAdmin, businessId);
}
