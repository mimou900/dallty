import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { audienceOf } from "@/features/business/audience";
import { haversineKm } from "@/features/search/distance";
import { centreOf, isWilaya, NEAR_KM, wilayaNumber } from "@/features/search/wilaya-places";
import { isSalonCalendar } from "@/features/booking/any-specialist";

/**
 * "Professionnels" search mode (Search redesign, §16) — there is no
 * marketplace-wide staff search anywhere in the app today; every existing
 * `staff` query is scoped to a single business (its own booking page). This
 * is a new, deliberately simple query rather than a new RPC: `staff` and
 * `businesses` are both already publicly readable under RLS ("Anyone reads
 * staff" / the public businesses policy — confirmed live), so a plain
 * embedded-join select does the job without a database migration. Same
 * security shape as `searchBusinesses` (public, rate-limited, hard-capped
 * page size) — just built on PostgREST's join instead of an RPC.
 *
 * Rating: there is no per-staff rating aggregate anywhere at marketplace
 * scale (the one that exists, in `business.$businessSlug.tsx`, scans the
 * `reviews` table for a single business at a time — not safe to run
 * unbounded across the whole marketplace). Each professional's card shows
 * their business's real aggregate rating instead of a fabricated per-staff
 * number — an honest proxy, not invented precision.
 */

const SORTS = ["relevance", "distance", "rating"] as const;

const searchInput = z.object({
  countryCode: z.string().length(2),
  query: z.string().trim().max(120).optional(),
  city: z.string().trim().max(120).optional(),
  /** Where, as in `searchBusinesses`: neither is the visitor's own place. */
  near: z
    .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
    .optional(),
  wilaya: z.number().int().refine(isWilaya).optional(),
  sort: z.enum(SORTS).default("relevance"),
  limit: z.number().int().min(1).max(50).optional(),
});

export type SearchProfessionalsInput = z.infer<typeof searchInput>;

export const searchProfessionals = createServerFn({ method: "POST" })
  .validator((input: unknown) => searchInput.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertRateLimit, clientIpFromHeaders } = await import("@/lib/server/rate-limit.server");
    const { getRequest } = await import("@tanstack/react-start/server");

    const ip = clientIpFromHeaders(getRequest()?.headers ?? new Headers());
    const eff_limit = Math.min(Math.max(data.limit ?? 20, 1), 50);
    const countryCode = data.countryCode.toUpperCase();

    // Mirrors search_businesses_page()'s own gate exactly (brief §4/§25/§41):
    // this query filters by businesses.country_code directly (no RPC in front
    // of it to enforce this), so the check has to live here instead. A
    // disabled/unknown country returns an empty result, not an error — same
    // "no enumeration hint" behavior as the RPC, not a distinguishable failure
    // a client could use to probe which country codes exist.
    const { data: marketRow } = await supabaseAdmin
      .from("countries")
      .select("iso_code")
      .eq("iso_code", countryCode)
      .eq("marketplace_enabled", true)
      .maybeSingle();
    if (!marketRow) return { results: [] };

    const { boxAround, mayOpenWilaya, reachOf, visitorPlace } =
      await import("@/features/search/server/visitor-place.server");
    const place = visitorPlace(data);
    const guessed = place.source === "guess" || place.source === "unknown";
    if (!guessed && !(await mayOpenWilaya(supabaseAdmin, place.wilaya))) return { results: [] };
    const at = data.near ?? centreOf(place.wilaya);
    const box = boxAround(at, data.near ? NEAR_KM : reachOf(place.wilaya));

    const [rateLimitOutcome, staffOutcome] = await Promise.allSettled([
      assertRateLimit(supabaseAdmin, `marketplace_professionals:${ip}`, 60, 10),
      (() => {
        let q = supabaseAdmin
          .from("staff")
          .select(
            `id, full_name, full_name_ar, title, title_ar, avatar_url, business_id,
             businesses!inner(id, slug, name, name_ar, city, district, area, area_ar,
               latitude, longitude, rating, review_count, is_listed, is_active,
               country_code, business_type, categories, amenities)`,
          )
          .eq("is_active", true)
          .eq("businesses.is_listed", true)
          .eq("businesses.is_active", true)
          .eq("businesses.country_code", countryCode)
          .gte("businesses.latitude", box._min_lat)
          .lte("businesses.latitude", box._max_lat)
          .gte("businesses.longitude", box._min_lng)
          .lte("businesses.longitude", box._max_lng)
          .limit(eff_limit);
        if (data.city) q = q.eq("businesses.city", data.city);
        if (data.query) q = q.ilike("full_name", `%${data.query}%`);
        return q;
      })(),
    ]);
    if (rateLimitOutcome.status === "rejected") throw rateLimitOutcome.reason;
    if (staffOutcome.status === "rejected") throw staffOutcome.reason;
    const { data: rows, error } = staffOutcome.value;
    if (error) throw new Error("PROFESSIONAL_SEARCH_FAILED");

    const staffRows = (
      (rows ?? []) as unknown as Array<{
        id: string;
        full_name: string;
        full_name_ar: string | null;
        title: string | null;
        title_ar: string | null;
        avatar_url: string | null;
        business_id: string;
        businesses: {
          id: string;
          slug: string;
          name: string;
          name_ar: string | null;
          city: string | null;
          district: string | null;
          area: string | null;
          area_ar: string | null;
          latitude: number | null;
          longitude: number | null;
          rating: number | null;
          review_count: number | null;
          country_code: string;
          business_type: string | null;
          categories: string[] | null;
          amenities: string[] | null;
        };
      }>
    ).filter(({ businesses: b, ...s }) => {
      if (isSalonCalendar(s, b.name)) return false;
      return data.near
        ? haversineKm(at, { lat: Number(b.latitude), lng: Number(b.longitude) }) <= NEAR_KM
        : wilayaNumber(b.district || b.city) === place.wilaya;
    });

    const staffIds = staffRows.map((s) => s.id);
    const topServicesByStaff = new Map<
      string,
      { name: string; price: number; durationMinutes: number | null }[]
    >();
    const startingPriceByStaff = new Map<string, number>();
    if (staffIds.length > 0) {
      const { data: svcRows } = await supabaseAdmin
        .from("staff_services")
        .select(
          "staff_id, custom_price, custom_duration_minutes, services(name, name_ar, price, duration_minutes)",
        )
        .in("staff_id", staffIds);
      for (const row of (svcRows ?? []) as unknown as Array<{
        staff_id: string;
        custom_price: number | null;
        custom_duration_minutes: number | null;
        services: {
          name: string;
          name_ar: string | null;
          price: number;
          duration_minutes: number;
        } | null;
      }>) {
        if (!row.services) continue;
        const price = row.custom_price ?? row.services.price;
        const durationMinutes =
          row.custom_duration_minutes ?? row.services.duration_minutes ?? null;
        const list = topServicesByStaff.get(row.staff_id) ?? [];
        if (list.length < 3) list.push({ name: row.services.name, price, durationMinutes });
        topServicesByStaff.set(row.staff_id, list);
        const current = startingPriceByStaff.get(row.staff_id);
        if (current === undefined || price < current) startingPriceByStaff.set(row.staff_id, price);
      }
    }

    const results = staffRows.map((s) => ({
      id: s.id,
      businessId: s.business_id,
      businessSlug: s.businesses.slug,
      fullName: s.full_name,
      fullNameAr: s.full_name_ar,
      title: s.title,
      titleAr: s.title_ar,
      avatarUrl: s.avatar_url,
      businessName: s.businesses.name,
      businessNameAr: s.businesses.name_ar,
      city: s.businesses.city,
      area: s.businesses.area,
      areaAr: s.businesses.area_ar,
      latitude: s.businesses.latitude,
      longitude: s.businesses.longitude,
      // Business-level aggregate — see file doc comment on why this isn't per-staff.
      rating: s.businesses.rating,
      reviewCount: s.businesses.review_count,
      countryCode: s.businesses.country_code,
      businessType: s.businesses.business_type,
      audience: audienceOf(s.businesses),
      topServices: topServicesByStaff.get(s.id) ?? [],
      startingPrice: startingPriceByStaff.get(s.id) ?? null,
    }));

    if (data.sort === "rating") results.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
    // "distance"/"relevance" sorting happens client-side against the visitor's
    // real coordinates, same as `/search` already does for businesses today —
    // this query has no PostGIS distance calc to sort by server-side.

    return { results };
  });
