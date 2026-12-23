import { getRequest } from "@tanstack/react-start/server";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/integrations/supabase/types";
import { isLang, resolveInitialLang, type Lang } from "@/lib/i18n";

/** The language of whoever is making this request. */
export function requestLang(): Lang {
  const headers = getRequest()?.headers;
  return resolveInitialLang({
    search: undefined,
    cookieHeader: headers?.get("cookie"),
    acceptLanguageHeader: headers?.get("accept-language"),
  });
}

/** The language someone last used Dallty in. */
export async function userLang(
  supabaseAdmin: SupabaseClient<Database>,
  userId: string,
): Promise<Lang> {
  const { data } = await supabaseAdmin
    .from("profiles")
    .select("locale")
    .eq("id", userId)
    .maybeSingle();
  return isLang(data?.locale) ? data.locale : "en";
}
