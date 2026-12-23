import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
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

    const { data: bookings, error } = await supabaseAdmin
      .from("bookings")
      .select(
        "id, customer_id, customer_name, customer_phone, service_id, staff_id, starts_at, status, total_price",
      )
      .eq("business_id", data.businessId)
      .order("starts_at", { ascending: false })
      .limit(2000);
    if (error) throw new Error(sanitizeDbError(error));

    const customerIds = [
      ...new Set(
        (bookings ?? []).map((b) => b.customer_id).filter((id): id is string => id !== null),
      ),
    ];
    // Walk-ins have no account; their phone number is what makes them the same person.
    const guestKey = (b: { customer_id: string | null; customer_phone: string | null }) =>
      b.customer_id ? null : b.customer_phone;
    const guestPhones = [
      ...new Set((bookings ?? []).map(guestKey).filter((p): p is string => Boolean(p))),
    ];

    const [{ data: profiles }, { data: services }] = await Promise.all([
      customerIds.length
        ? supabaseAdmin
            .from("profiles")
            .select(
              "id, full_name, phone, gender, birthday, skin_type, hair_type, allergies, beauty_notes",
            )
            .in("id", customerIds)
        : Promise.resolve({ data: [] }),
      supabaseAdmin.from("services").select("id, name").eq("business_id", data.businessId),
    ]);

    const serviceName = new Map((services ?? []).map((s) => [s.id, s.name]));
    const now = Date.now();

    const people = [
      ...customerIds.map((id) => ({ id, isGuest: false })),
      ...guestPhones.map((id) => ({ id, isGuest: true })),
    ];
    return people.map(({ id, isGuest }) => {
      const mine = (bookings ?? []).filter((b) =>
        isGuest ? guestKey(b) === id : b.customer_id === id,
      );
      const completed = mine.filter((b) => b.status === "completed");
      const upcoming = mine
        .filter((b) => new Date(b.starts_at).getTime() > now && b.status !== "cancelled")
        .sort((a, b) => +new Date(a.starts_at) - +new Date(b.starts_at))[0];
      const past = mine.filter((b) => new Date(b.starts_at).getTime() <= now)[0];
      const counts = new Map<string, number>();
      mine.forEach((b) => counts.set(b.service_id, (counts.get(b.service_id) ?? 0) + 1));
      const favourite = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
      const profile = profiles?.find((p) => p.id === id);

      return {
        id,
        isGuest,
        fullName: profile?.full_name || mine.find((b) => b.customer_name)?.customer_name || "",
        phone: isGuest ? id : (profile?.phone ?? ""),
        gender: profile?.gender ?? null,
        birthday: profile?.birthday ?? null,
        skinType: profile?.skin_type ?? null,
        hairType: profile?.hair_type ?? null,
        allergies: profile?.allergies ?? null,
        notes: profile?.beauty_notes ?? null,
        bookings: mine.length,
        cancelled: mine.filter((b) => b.status === "cancelled").length,
        totalSpent: completed.reduce((sum, b) => sum + Number(b.total_price ?? 0), 0),
        lastVisit: past?.starts_at ?? null,
        nextVisit: upcoming?.starts_at ?? null,
        favouriteService: favourite ? (serviceName.get(favourite) ?? null) : null,
      };
    });
  });
