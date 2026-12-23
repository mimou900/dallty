import type { Db } from "@/integrations/supabase/db";

import { sanitizeDbError } from "@/lib/server/db-error.server";

/** Checks the Super-Admin-managed reserved word list. Case-insensitive. */
export async function isReservedSlug(supabase: Db, slug: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("reserved_slugs")
    .select("id")
    .eq("active", true)
    .ilike("slug", slug)
    .maybeSingle();
  if (error) throw new Error(sanitizeDbError(error));
  return Boolean(data);
}

/**
 * Finds a free slug starting from `base`, appending -2, -3, ... on collision.
 * Checks both the live table and its redirect-history table so a retired
 * slug is never reissued. Parameterized over table names so a future entity
 * (categories, specialists, cities) can reuse this without a rewrite --
 * businesses is the only caller today.
 */
export async function resolveUniqueSlug(params: {
  supabase: Db;
  table: "businesses";
  redirectTable: "business_slug_redirects";
  redirectColumn: "old_slug";
  base: string;
}): Promise<string> {
  const { supabase, table, redirectTable, redirectColumn, base } = params;
  let candidate = base;
  let suffix = 1;
  for (;;) {
    const [{ data: liveHit }, { data: retiredHit }] = await Promise.all([
      supabase.from(table).select("id").ilike("slug", candidate).maybeSingle(),
      supabase.from(redirectTable).select("id").ilike(redirectColumn, candidate).maybeSingle(),
    ]);
    if (!liveHit && !retiredHit) return candidate;
    suffix += 1;
    candidate = `${base}-${suffix}`;
  }
}
