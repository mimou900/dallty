import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { clientBook, type Visit } from "@/features/desk/client-book";
import type { Db } from "@/integrations/supabase/db";
import { sanitizeDbError } from "@/lib/server/db-error.server";

const businessInput = z.object({ businessId: z.string().uuid() });

/**
 * Customer book for a single business: every client who ever booked there,
 * with spend, visit counts and contact details. Owners/managers only.
 */
export const listBusinessCustomers = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: { businessId: string }) => businessInput.parse(input))
  .handler(async ({ data, context }) => {
    const { assertCanManageBusiness } =
      await import("@/features/business/server/business-crm.server");
    await assertCanManageBusiness(context, data.businessId);

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [bookings, { data: services }, { data: team }] = await Promise.all([
      readVisits(supabaseAdmin, data.businessId),
      supabaseAdmin.from("services").select("id, name").eq("business_id", data.businessId),
      supabaseAdmin.from("staff").select("id, full_name").eq("business_id", data.businessId),
    ]);
    const book = clientBook(bookings);
    const accounts = [...new Set(bookings.flatMap((b) => (b.customer_id ? [b.customer_id] : [])))];
    const profiles = new Map(
      (
        await Promise.all(
          Array.from({ length: Math.ceil(accounts.length / 100) }, async (_, i) => {
            const { data: found, error } = await supabaseAdmin
              .from("profiles")
              .select("id, full_name, phone, birthday, allergies, beauty_notes")
              .in("id", accounts.slice(i * 100, (i + 1) * 100));
            if (error) throw new Error(sanitizeDbError(error));
            return found ?? [];
          }),
        )
      )
        .flat()
        .map((p) => [p.id, p]),
    );
    const known = new Set(accounts);
    const serviceName = new Map((services ?? []).map((s) => [s.id, s.name]));
    const staffName = new Map((team ?? []).map((s) => [s.id, s.full_name]));

    return [...book].map(([id, { serviceId, staffId, name, ...stats }]) => {
      const profile = profiles.get(id);
      const isGuest = !known.has(id);
      return {
        id,
        isGuest,
        fullName: profile?.full_name || name || "",
        phone: isGuest ? id : (profile?.phone ?? ""),
        birthday: profile?.birthday ?? null,
        allergies: profile?.allergies ?? null,
        notes: profile?.beauty_notes ?? null,
        ...stats,
        favouriteService: serviceId ? (serviceName.get(serviceId) ?? null) : null,
        usualStaff: staffId && (team ?? []).length > 1 ? (staffName.get(staffId) ?? null) : null,
      };
    });
  });

const PAGE = 1000;
/** Far more than any salon has: only there so one request can never run away. */
const MAX_VISITS = 20_000;

/** Every appointment of the salon, newest first, a page at a time. */
async function readVisits(db: Db, businessId: string) {
  const rows: Visit[] = [];
  for (let start = 0; start < MAX_VISITS; start += PAGE) {
    const { data, error } = await db
      .from("bookings")
      .select(
        "customer_id, customer_name, customer_phone, service_id, staff_id, starts_at, status, total_price",
      )
      .eq("business_id", businessId)
      .order("starts_at", { ascending: false })
      .order("id")
      .range(start, start + PAGE - 1);
    if (error) throw new Error(sanitizeDbError(error));
    rows.push(...data);
    if (data.length < PAGE) break;
  }
  return rows;
}

/** The last appointments of one client in this salon. */
export const listClientVisits = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        businessId: z.string().uuid(),
        /** An account, or the phone number of someone without one. */
        client: z.union([
          z.object({ id: z.string().uuid() }),
          z.object({ phone: z.string().min(3).max(40) }),
        ]),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { assertCanManageBusiness } =
      await import("@/features/business/server/business-crm.server");
    await assertCanManageBusiness(context, data.businessId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const query = supabaseAdmin
      .from("bookings")
      .select("id, starts_at, status, total_price, payment_status, service_id, staff_id")
      .eq("business_id", data.businessId);
    const { data: rows, error } = await (
      "id" in data.client
        ? query.eq("customer_id", data.client.id)
        : query.is("customer_id", null).eq("customer_phone", data.client.phone)
    )
      .order("starts_at", { ascending: false })
      .limit(30);
    if (error) throw new Error(sanitizeDbError(error));
    return rows;
  });
