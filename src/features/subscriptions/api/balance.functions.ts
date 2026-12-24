import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { ONLINE_METHODS } from "@/features/payments/online-methods";
import { TOPUP } from "@/features/subscriptions/balance";

/** Puts money on the salon's balance: returns the page to pay on, or null when it is paid. */
export const addToBalance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        businessId: z.string().uuid(),
        amount: z.number().int().min(TOPUP.min).max(TOPUP.max),
        method: z.enum(ONLINE_METHODS),
        lang: z.string().max(5),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
    const { startTopup } = await import("@/features/subscriptions/server/balance.server");
    const { getRequest } = await import("@tanstack/react-start/server");
    // Only the owner has a balance: a manager runs the salon, but does not pay for it.
    const { data: mine } = await supabaseAdmin
      .from("businesses")
      .select("id")
      .eq("id", data.businessId)
      .eq("owner_id", context.userId)
      .maybeSingle();
    if (!mine) throw new Error("NOT_AUTHORIZED");
    await assertRateLimit(supabaseAdmin, `add_balance:${data.businessId}`, 15, 10);
    const url = await startTopup(supabaseAdmin, {
      ...data,
      userId: context.userId,
      email: typeof context.claims.email === "string" ? context.claims.email : "",
      origin: new URL(getRequest().url).origin,
    });
    return { url };
  });

/** Back from the payment page. */
export const addedToBalance = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ id: z.string().uuid() }).parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
    const { settleTopup } = await import("@/features/subscriptions/server/balance.server");
    await assertRateLimit(supabaseAdmin, `balance_result:${data.id}`, 60, 10);
    const { state } = await settleTopup(supabaseAdmin, data.id);
    return { state };
  });
