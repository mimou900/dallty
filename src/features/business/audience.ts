/**
 * Who a salon receives. In Algeria a barber's shop is for men and a hair salon is for women, so
 * this comes before everything else: before the category, the price or the distance.
 *
 * It is kept in `businesses.amenities` as one of three values. A salon that never answered is
 * read from its types; a spa or a skin clinic says nothing about it, and then neither do we.
 */
export type Audience = "women" | "men" | "both";
/** What a client looks for. */
export type Who = "all" | "women" | "men";

const AMENITY: Record<Audience, string> = {
  women: "women_only",
  men: "men_only",
  both: "women_and_men",
};
export const AUDIENCE_AMENITIES = Object.values(AMENITY);

/** Names of `categories` and of `businesses.business_type`. */
const FOR_MEN = new Set(["Barbershop"]);
const FOR_WOMEN = new Set([
  "Hair Salon",
  "Hair studio",
  "Beauty Salon",
  "Beauty salon",
  "Nail Salon",
  "Nail studio",
  "Makeup Studio",
  "Makeup studio",
  "Permanent Makeup",
  "Eyebrows & Lashes",
]);

export function audienceOf(salon: {
  amenities?: string[] | null;
  categories?: string[] | null;
  business_type?: string | null;
}): Audience | null {
  for (const audience of ["both", "women", "men"] as const)
    if (salon.amenities?.includes(AMENITY[audience])) return audience;
  const types = [...(salon.categories ?? []), salon.business_type ?? ""];
  const men = types.some((type) => FOR_MEN.has(type));
  const women = types.some((type) => FOR_WOMEN.has(type));
  return men && women ? "both" : men ? "men" : women ? "women" : null;
}

/** The salon's amenities with a new answer in place of the old one. */
export function withAudience(amenities: string[] | null | undefined, audience: Audience) {
  return [...(amenities ?? []).filter((a) => !AUDIENCE_AMENITIES.includes(a)), AMENITY[audience]];
}

/** May this client go there? A salon we know nothing about stays in the list. */
export function receives(audience: Audience | null, who: Who) {
  return who === "all" || audience === null || audience === "both" || audience === who;
}

/** The salons that said it come before the ones we know nothing about. */
export function sureFirst<T extends { audience: Audience | null }>(salons: T[], who: Who): T[] {
  if (who === "all") return salons;
  return [...salons.filter((s) => s.audience), ...salons.filter((s) => !s.audience)];
}

/** Is this category worth showing to them? */
export function categorySuits(category: string, who: Who | Audience) {
  if (who === "men") return !FOR_WOMEN.has(category);
  if (who === "women") return !FOR_MEN.has(category);
  return true;
}
