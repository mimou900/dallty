import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { audienceOf } from "@/features/business/audience";
import { centreOf, isWilaya, NEAR_KM, wilayaNumber } from "@/features/search/wilaya-places";
import type { Database } from "@/integrations/supabase/types";

/**
 * Real, server-side, rate-limited, cursor-paginated marketplace search (Project 08) —
 * replaces the client-side-filtering approach `useLiveBusinesses()` used (still present,
 * still used by the homepage's "nearby" rail; not removed, see the architecture doc for why).
 * All ranking/visibility logic lives in `search_businesses_page()` (the core migration) —
 * this file is a thin, validated, rate-limited, anti-enumeration wrapper around it, never a
 * second copy of that logic (brief §46, §50).
 */

const SORTS = ["relevance", "distance", "rating"] as const;

const coordsInput = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const searchInput = z.object({
  countryCode: z.string().length(2),
  query: z.string().trim().max(120).optional(),
  category: z.string().trim().max(120).optional(),
  regionId: z.string().uuid().optional(),
  city: z.string().trim().max(120).optional(),
  /** Where. Neither: the visitor's own place, as far as we know it. Never the whole country. */
  near: coordsInput.optional(),
  wilaya: z.number().int().refine(isWilaya).optional(),
  instantOnly: z.boolean().optional(),
  verifiedOnly: z.boolean().optional(),
  sort: z.enum(SORTS).default("relevance"),
  cursorScore: z.number().optional(),
  cursorId: z.string().uuid().optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

export type SearchBusinessesInput = z.infer<typeof searchInput>;

type Admin = (typeof import("@/integrations/supabase/client.server"))["supabaseAdmin"];
type Row = Database["public"]["Functions"]["search_businesses_page"]["Returns"][number];

/** Only what the cards show leaves the server. */
async function toCards(db: Admin, rows: Row[]) {
  // Women, men or both: the search function does not return what this is read from. Without
  // it the salons still show, going by their type alone.
  const { data: details } = rows.length
    ? await db
        .from("businesses")
        .select("id, amenities, categories")
        .in(
          "id",
          rows.map((r) => r.id),
        )
    : { data: [] };
  const detailsOf = new Map((details ?? []).map((d) => [d.id, d]));
  return rows.map((r) => ({
    id: r.id,
    slug: r.slug,
    name: r.name,
    name_ar: r.name_ar,
    city: r.city,
    district: r.district,
    area: r.area,
    area_ar: r.area_ar,
    image_url: r.image_url ?? r.cover_url,
    rating: r.rating,
    review_count: r.review_count,
    price_range: r.price_range,
    is_verified: r.is_verified,
    instant_booking: r.instant_booking,
    open_now: r.open_now,
    country_code: r.country_code,
    business_type: r.business_type,
    audience: audienceOf({ business_type: r.business_type, ...detailsOf.get(r.id) }),
    latitude: r.latitude,
    longitude: r.longitude,
    distance_km: r.distance_km,
  }));
}

const wilayaOfRow = (r: Row) => wilayaNumber(r.district || r.city);

async function limitVisitor(db: Admin, bucket: string, hits: number) {
  const { assertRateLimit, clientIpFromHeaders } = await import("@/lib/server/rate-limit.server");
  const { getRequest } = await import("@tanstack/react-start/server");
  const ip = clientIpFromHeaders(getRequest()?.headers ?? new Headers());
  await assertRateLimit(db, `${bucket}:${ip}`, hits, 10);
}

/**
 * Public search, no sign-in needed. Always inside one place: 40 km around the visitor, or one
 * wilaya, and at most four wilayas a day (`visitor-place.server.ts`). There is no way to ask for
 * every salon of the country, so nobody can copy the list.
 */
export const searchBusinesses = createServerFn({ method: "POST" })
  .validator((input: unknown) => searchInput.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { boxAround, mayOpenWilaya, reachOf, visitorPlace } =
      await import("@/features/search/server/visitor-place.server");

    const place = visitorPlace(data);
    // Generous enough for a real person going through results; a script hits the wall quickly.
    const [, allowed] = await Promise.all([
      limitVisitor(supabaseAdmin, "marketplace_search", 60),
      // A guess of ours is not something they went to look at.
      place.source === "guess" || place.source === "unknown"
        ? true
        : mayOpenWilaya(supabaseAdmin, place.wilaya),
    ]);
    if (!allowed) return { results: [], nextCursor: null, place, tooMany: true };

    const at = data.near ?? centreOf(place.wilaya);
    const reach = data.near ? NEAR_KM : reachOf(place.wilaya);
    const belongs = (r: Row) =>
      data.near ? (r.distance_km ?? Infinity) <= NEAR_KM : wilayaOfRow(r) === place.wilaya;
    const cursorField =
      data.sort === "distance" ? "distance_km" : data.sort === "rating" ? "rating" : "rank_score";
    const limit = data.limit ?? 20;

    // The box is wider than the place, so a page can come back with fewer salons than asked:
    // then the next one is read too.
    const found: Row[] = [];
    let cursor =
      data.cursorScore !== undefined && data.cursorId
        ? { score: data.cursorScore, id: data.cursorId }
        : null;
    let more = true;
    for (let page = 0; page < 6 && more && found.length < limit; page++) {
      const { data: rows, error } = await supabaseAdmin.rpc("search_businesses_page", {
        _country_code: data.countryCode.toUpperCase(),
        _query: data.query || undefined,
        _category: data.category || undefined,
        _region_id: data.regionId || undefined,
        _city: data.city || undefined,
        _lat: at.lat,
        _lng: at.lng,
        _instant_only: data.instantOnly ?? false,
        _verified_only: data.verifiedOnly ?? false,
        _sort: data.sort,
        _cursor_score: cursor?.score,
        _cursor_id: cursor?.id,
        _limit: 50,
        ...boxAround(at, reach),
      });
      if (error) throw new Error("SEARCH_FAILED");
      more = false;
      for (const row of rows ?? []) {
        if (found.length === limit) {
          more = true;
          break;
        }
        cursor = { score: Number(row[cursorField] ?? 0), id: row.id };
        if (belongs(row)) found.push(row);
      }
      more ||= (rows ?? []).length === 50;
    }

    return {
      results: await toCards(supabaseAdmin, found),
      nextCursor: more ? cursor : null,
      place,
      tooMany: false,
    };
  });

/** Kept for a few minutes: the number of salons of each wilaya hardly moves. */
let counted: { at: number; wilayas: { wilaya: number; salons: number }[] } | null = null;

async function salonsPerWilaya(db: Admin) {
  if (counted && Date.now() - counted.at < 5 * 60 * 1000) return counted.wilayas;
  const { data, error } = await db
    .from("businesses")
    .select("city, district")
    .is("deleted_at", null)
    .eq("is_active", true)
    .eq("marketplace_status", "approved")
    .eq("is_test", false)
    .eq("country_code", "DZ");
  if (error) return counted?.wilayas ?? [];
  const salons = new Map<number, number>();
  for (const b of data) {
    const n = wilayaNumber(b.district || b.city);
    if (n) salons.set(n, (salons.get(n) ?? 0) + 1);
  }
  const wilayas = [...salons]
    .map(([wilaya, count]) => ({ wilaya, salons: count }))
    .sort((a, b) => b.salons - a.salons);
  counted = { at: Date.now(), wilayas };
  return wilayas;
}

/** Which wilayas have salons, and how many. Names and numbers only. */
export const wilayasWithSalons = createServerFn({ method: "GET" }).handler(async () => {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return salonsPerWilaya(supabaseAdmin);
});

const ON_HOME = 8;
const homeInput = z.object({
  near: coordsInput.optional(),
  wilaya: z.number().int().refine(isWilaya).optional(),
});

/**
 * The homepage of this visitor: a few salons where they are. Nothing there yet: the few closest
 * ones, and the name of the wilaya they are in.
 */
export const homeSalons = createServerFn({ method: "POST" })
  .validator((input: unknown) => homeInput.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { mayOpenWilaya, visitorPlace } =
      await import("@/features/search/server/visitor-place.server");

    const place = visitorPlace(data);
    const guessed = place.source === "guess" || place.source === "unknown";
    const [, wilayas, allowed] = await Promise.all([
      limitVisitor(supabaseAdmin, "home_salons", 60),
      salonsPerWilaya(supabaseAdmin),
      guessed || mayOpenWilaya(supabaseAdmin, place.wilaya),
    ]);
    if (!allowed)
      return { place, salons: [], from: place.wilaya, here: false, wilayas, tooMany: true };

    const at = data.near ?? centreOf(place.wilaya);
    const { data: rows, error } = await supabaseAdmin.rpc("search_businesses_page", {
      _country_code: "DZ",
      _lat: at.lat,
      _lng: at.lng,
      _sort: "distance",
      _limit: 50,
    });
    if (error) throw new Error("SEARCH_FAILED");
    const all = rows ?? [];
    const here = all.filter((r) =>
      data.near ? (r.distance_km ?? Infinity) <= NEAR_KM : wilayaOfRow(r) === place.wilaya,
    );
    // Nobody here yet: the wilaya of the closest salon, not a mix of far places.
    const from = here.length ? place.wilaya : ((all[0] && wilayaOfRow(all[0])) ?? place.wilaya);
    const shown = here.length ? here : all.filter((r) => wilayaOfRow(r) === from);
    return {
      place,
      salons: await toCards(supabaseAdmin, shown.slice(0, ON_HOME)),
      from,
      /** False: these are the closest ones, further away. */
      here: here.length > 0,
      wilayas,
      tooMany: false,
    };
  });

const availabilityInput = z.object({ businessId: z.string().uuid() });

/**
 * A discovery hint ("Next available Thursday" / "Currently fully booked", brief §5, §23) —
 * deliberately NOT called as part of the bulk search page (would mean N extra queries per
 * results page); fetched per-card as it scrolls into view instead. Always defers to
 * get_available_slots() at actual booking time — this is informational only, never
 * booking-authoritative (brief §24).
 */
export const getBusinessAvailabilitySummary = createServerFn({ method: "POST" })
  .validator((input: unknown) => availabilityInput.parse(input))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertRateLimit, clientIpFromHeaders } = await import("@/lib/server/rate-limit.server");
    const { getRequest } = await import("@tanstack/react-start/server");

    const ip = clientIpFromHeaders(getRequest()?.headers ?? new Headers());
    await assertRateLimit(supabaseAdmin, `availability_summary:${ip}`, 120, 10);

    const { data: rows, error } = await supabaseAdmin.rpc("get_business_next_available", {
      _business_id: data.businessId,
      _days: 14,
    });
    if (error) throw new Error("AVAILABILITY_LOOKUP_FAILED");
    const row = rows?.[0];
    return {
      nextAvailableDay: row?.next_available_day ?? null,
      fullyBookedHorizon: row?.fully_booked_horizon ?? true,
    };
  });
