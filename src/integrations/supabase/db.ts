import type { SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "./types";

/** Any Supabase client on Dallty's database: the visitor's own, or the server's admin one. */
export type Db = SupabaseClient<Database>;
