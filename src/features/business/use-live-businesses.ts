import type { Audience } from "@/features/business/audience";
import { provinceOfCity } from "@/features/search/arab-cities";
import type { Business } from "@/lib/dallty-content";
import { coverFor } from "@/features/business/stock-photo";
import type { searchBusinesses } from "@/features/search/api/marketplace-search.functions";
import { picture } from "@/lib/pictures";

export type LiveBusiness = Business & {
  countryCode: string;
  state: string;
  city: string;
  businessType: string;
  /** Its own photo, or null. `image` falls back to a drawing. */
  cover: string | null;
  /** Null when neither the salon nor its type says it. */
  audience: Audience | null;
  lat: number | null;
  lng: number | null;
};

export type SearchRow = Awaited<ReturnType<typeof searchBusinesses>>["results"][number];

/** Shared row→card shape, used by both the client hook below and the
 *  homepage route's SSR `loader` (`src/routes/index.tsx`) — the loader calls
 *  `searchBusinesses` directly (no HTTP hop when it runs server-side) and
 *  needs the exact same transform so its result can seed this hook's
 *  `useQuery` as `initialData` without drifting from what a normal client
 *  fetch would have produced. */
export function mapSearchRowToLiveBusiness(b: SearchRow): LiveBusiness {
  return {
    id: b.id,
    slug: b.slug,
    image: b.image_url ? picture(b.image_url) : coverFor(b.business_type),
    en: { name: b.name, area: b.area ?? "", tags: `${b.area ?? ""} · ${b.city ?? ""}` },
    ar: {
      name: b.name_ar ?? b.name,
      area: b.area_ar ?? b.area ?? "",
      tags: b.area_ar ?? b.area ?? "",
    },
    rating: Number(b.rating),
    reviews: b.review_count ?? 0,
    distanceKm: Number(b.distance_km ?? 0),
    price: b.price_range ?? "$$",
    open: b.open_now,
    instant: Boolean(b.instant_booking),
    verified: Boolean(b.is_verified),
    category: b.business_type ?? undefined,
    countryCode: (b.country_code ?? "").toUpperCase(),
    state: provinceOfCity((b.country_code ?? "").toUpperCase(), b.district || b.city || ""),
    city: b.city ?? "",
    businessType: b.business_type ?? "",
    cover: b.image_url && picture(b.image_url),
    audience: b.audience,
    lat: b.latitude === null || b.latitude === undefined ? null : Number(b.latitude),
    lng: b.longitude === null || b.longitude === undefined ? null : Number(b.longitude),
  };
}
