import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sanitizeDbError } from "@/lib/db-error.server";

/** Every appointment belonging to the signed-in specialist, with names resolved. */
export const listMyAppointments = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const { requireStaffRecord } = await import("@/lib/staff-desk.server");
    const { staffId, businessId } = await requireStaffRecord(context.supabase, context.userId);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: bookings, error } = await supabaseAdmin
      .from("bookings")
      .select(
        "id, customer_id, business_id, service_id, staff_id, starts_at, ends_at, status, total_price, notes, created_at",
      )
      .eq("staff_id", staffId)
      .order("starts_at", { ascending: false })
      .limit(1000);
    if (error) throw new Error(sanitizeDbError(error));

    const customerIds = [
      ...new Set(
        (bookings ?? []).map((b) => b.customer_id).filter((id): id is string => id !== null),
      ),
    ];

    const [{ data: services }, profilesResult, { data: myServices }] = await Promise.all([
      supabaseAdmin
        .from("services")
        .select("id, name, duration_minutes, price, discount_price, is_active")
        .eq("business_id", businessId),
      customerIds.length
        ? supabaseAdmin.from("profiles").select("id, full_name, phone").in("id", customerIds)
        : Promise.resolve({
            data: [] as { id: string; full_name: string; phone: string | null }[],
          }),
      supabaseAdmin.from("staff_services").select("service_id").eq("staff_id", staffId),
    ]);

    const profiles = profilesResult.data ?? [];
    const mine = new Set((myServices ?? []).map((r) => r.service_id));
    const serviceById = new Map((services ?? []).map((s) => [s.id, s]));
    const profileById = new Map(profiles.map((p) => [p.id, p]));

    return {
      staffId,
      businessId,
      appointments: (bookings ?? []).map((b) => {
        const s = serviceById.get(b.service_id);
        const p = b.customer_id ? profileById.get(b.customer_id) : undefined;
        return {
          id: b.id,
          customerId: b.customer_id,
          customerName: p?.full_name || "Guest",
          customerPhone: p?.phone ?? null,
          serviceId: b.service_id,
          serviceName: s?.name ?? "Service",
          duration: s?.duration_minutes ?? 0,
          startsAt: b.starts_at,
          endsAt: b.ends_at,
          status: b.status as "pending" | "confirmed" | "completed" | "cancelled",
          totalPrice: Number(b.total_price ?? 0),
          notes: b.notes ?? null,
        };
      }),
      services: (services ?? [])
        .filter((s) => s.is_active && mine.has(s.id))
        .map((s) => ({
          id: s.id,
          name: s.name,
          duration: s.duration_minutes,
          price: Number(s.discount_price ?? s.price),
        })),
      customers: customerIds.map((id) => ({
        id,
        name: profileById.get(id)?.full_name || "",
        phone: profileById.get(id)?.phone ?? null,
      })),
    };
  });
