import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sanitizeDbError } from "@/lib/server/db-error.server";

/** Clients this professional has already seen at one of their salons, to book them again. */
export const listMyClients = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) => z.object({ businessId: z.string().uuid() }).parse(input))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: places, error } = await supabaseAdmin
      .from("staff")
      .select("id")
      .eq("user_id", context.userId)
      .eq("business_id", data.businessId)
      .eq("is_active", true);
    if (error) throw new Error(sanitizeDbError(error));
    if (!places.length) throw new Error("NOT_AUTHORIZED");

    const { data: bookings, error: bookingsError } = await supabaseAdmin
      .from("bookings")
      .select("customer_id")
      .in(
        "staff_id",
        places.map((p) => p.id),
      )
      .not("customer_id", "is", null)
      .order("starts_at", { ascending: false })
      .limit(1000);
    if (bookingsError) throw new Error(sanitizeDbError(bookingsError));
    const ids = [...new Set(bookings.flatMap((b) => b.customer_id ?? []))].slice(0, 300);
    if (!ids.length) return [];
    const { data: people, error: peopleError } = await supabaseAdmin
      .from("profiles")
      .select("id, full_name, phone")
      .in("id", ids);
    if (peopleError) throw new Error(sanitizeDbError(peopleError));
    return people.map((p) => ({ id: p.id, name: p.full_name, phone: p.phone, isGuest: false }));
  });
