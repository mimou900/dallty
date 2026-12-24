import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import {
  clientBook,
  clientKey,
  clientTags,
  type ClientTag,
  type Visit,
} from "@/features/desk/client-book";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { sanitizeDbError } from "@/lib/server/db-error.server";

const PAGE = 1000;
const CHUNK = 100;

/**
 * Who each booking is for: name and phone, keyed by booking id. Customer profiles are
 * readable only by their owner, so the salon side cannot join them from the browser.
 * Owners and roles that may view bookings get the whole salon; anyone else gets only
 * the bookings assigned to them.
 */
export const listBookingContacts = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .validator((input: unknown) =>
    z
      .object({
        businessIds: z.array(z.string().uuid()).min(1).max(500),
        from: z.string().datetime({ offset: true }),
        to: z.string().datetime({ offset: true }),
      })
      .parse(input),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { hasPermission } = await import("@/lib/server/permissions.server");

    const [{ data: isPlatform }, { data: myStaff }] = await Promise.all([
      supabaseAdmin.rpc("is_platform_admin", { _user_id: context.userId }),
      supabaseAdmin.from("staff").select("id").eq("user_id", context.userId),
    ]);
    const myStaffIds = (myStaff ?? []).map((s) => s.id);

    const whole: string[] = [];
    if (isPlatform) whole.push(...data.businessIds);
    else
      await Promise.all(
        data.businessIds.map(async (businessId) => {
          const [{ data: owns }, permitted] = await Promise.all([
            supabaseAdmin.rpc("owns_business", { _user_id: context.userId, _salon_id: businessId }),
            hasPermission(context, businessId, "booking.view"),
          ]);
          if (owns || permitted) whole.push(businessId);
        }),
      );
    const ownOnly = data.businessIds.filter((id) => !whole.includes(id));

    // How often each client came before: two years is plenty to know a regular.
    const past = new Date(Date.now() - 2 * 365 * 86_400_000).toISOString();

    async function read(
      scope: { businessIds: string[]; staffIds?: string[] },
      from = data.from,
      to = data.to,
    ) {
      const rows: ({ id: string } & Visit)[] = [];
      if (!scope.businessIds.length || scope.staffIds?.length === 0) return rows;
      for (let start = 0; ; start += PAGE) {
        let query = supabaseAdmin
          .from("bookings")
          .select(
            "id, customer_id, customer_name, customer_phone, service_id, staff_id, starts_at, status, total_price",
          )
          .in("business_id", scope.businessIds)
          .gte("starts_at", from)
          .lte("starts_at", to);
        if (scope.staffIds) query = query.in("staff_id", scope.staffIds);
        const { data: page, error } = await query.order("id").range(start, start + PAGE - 1);
        if (error) throw new Error(sanitizeDbError(error));
        rows.push(...(page ?? []));
        if ((page ?? []).length < PAGE) return rows;
      }
    }

    const own = { businessIds: ownOnly, staffIds: myStaffIds };
    const now = new Date().toISOString();
    const [mine, theirs, history, ownHistory] = await Promise.all([
      read({ businessIds: whole }),
      read(own),
      read({ businessIds: whole }, past, now),
      read(own, past, now),
    ]);
    const rows = [...mine, ...theirs];
    const book = clientBook([...history, ...ownHistory]);

    const ids = [...new Set(rows.flatMap((r) => (r.customer_id ? [r.customer_id] : [])))];
    const chunks = Array.from({ length: Math.ceil(ids.length / CHUNK) }, (_, i) =>
      ids.slice(i * CHUNK, (i + 1) * CHUNK),
    );
    const profiles = new Map(
      (
        await Promise.all(
          chunks.map(async (chunk) => {
            const { data: found, error } = await supabaseAdmin
              .from("profiles")
              .select("id, full_name, phone")
              .in("id", chunk);
            if (error) throw new Error(sanitizeDbError(error));
            return found ?? [];
          }),
        )
      )
        .flat()
        .map((p) => [p.id, p]),
    );

    return Object.fromEntries(
      rows.map((r) => {
        const p = r.customer_id ? profiles.get(r.customer_id) : undefined;
        const before = book.get(clientKey(r) ?? "");
        return [
          r.id,
          {
            tags: clientTags(before ?? { visits: 0, noShows: 0, cancelled: 0 }),
            visits: before?.visits ?? 0,
            name: p?.full_name || r.customer_name || null,
            phone: p?.phone || r.customer_phone || null,
          },
        ];
      }),
    ) as Record<
      string,
      { name: string | null; phone: string | null; tags: ClientTag[]; visits: number }
    >;
  });
