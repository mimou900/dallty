import type { Db } from "@/integrations/supabase/db";
import { sanitizeDbError } from "@/lib/server/db-error.server";

import list from "./throwaway-domains.txt?raw";

let throwaway: Set<string> | undefined;

/** True when the domain, or the one above it, is a known throwaway mailbox. */
export function isThrowawayDomain(domain: string): boolean {
  throwaway ??= new Set(list.split("\n"));
  const parts = domain.toLowerCase().split(".");
  return parts.some((_, i) => throwaway!.has(parts.slice(i).join(".")));
}

/**
 * Whether people keep this address. The rules set in the admin pages come first, then the list of
 * known throwaway domains (disposable-email-domains on GitHub, public domain; replace the file
 * with a newer copy now and then).
 */
export async function isLastingEmail(supabaseAdmin: Db, email: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin.rpc("classify_email_domain", { _email: email });
  if (error) throw new Error(sanitizeDbError(error));
  if (data === "disposable_email" || data === "blocked_domain") return false;
  if (data !== "unknown_domain") return true;
  return !isThrowawayDomain(email.split("@").at(-1) ?? "");
}
