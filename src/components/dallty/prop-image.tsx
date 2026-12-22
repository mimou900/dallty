/** Dallty's own object set (public/props). Purely decorative: the label next to
 *  it always carries the meaning, so it is hidden from assistive tech. */
export type PropName =
  | "hair"
  | "barber"
  | "nails"
  | "makeup"
  | "skin"
  | "massage"
  | "spa"
  | "waxing"
  | "lashes"
  | "map"
  | "chair"
  | "shop"
  // Scenes for empty and error screens
  | "no-bookings"
  | "no-results"
  | "no-saved"
  | "no-alerts"
  | "error"
  | "celebrate";

export function PropImage({
  name,
  className = "size-16",
  eager,
}: {
  name: PropName;
  className?: string;
  eager?: boolean;
}) {
  return (
    <img
      src={`/props/${name}.webp`}
      alt=""
      aria-hidden
      width={480}
      height={480}
      loading={eager ? "eager" : "lazy"}
      decoding="async"
      draggable={false}
      className={`shrink-0 select-none object-contain ${className}`}
    />
  );
}

/** Real database categories (seed_categories.sql) to objects. */
const CATEGORY_PROPS: Record<string, PropName> = {
  "Hair Salon": "hair",
  Barbershop: "barber",
  "Beauty Salon": "chair",
  "Nail Salon": "nails",
  Spa: "spa",
  Massage: "massage",
  Waxing: "waxing",
  "Makeup Studio": "makeup",
  "Eyebrows & Lashes": "lashes",
  "Laser Hair Removal": "waxing",
  Skincare: "skin",
  "Permanent Makeup": "makeup",
  "Wellness Center": "spa",
};

export function propForCategory(defaultName: string): PropName {
  return CATEGORY_PROPS[defaultName] ?? "chair";
}

/** `services.category` values (see catalog-labels.ts) to objects. */
const SERVICE_PROPS: Record<string, PropName> = {
  hair: "hair",
  barber: "barber",
  nails: "nails",
  spa: "spa",
  facial: "skin",
  makeup: "makeup",
  waxing: "waxing",
  laser: "waxing",
  massage: "massage",
};

export function propForService(category: string | null | undefined): PropName {
  return SERVICE_PROPS[category?.toLowerCase() ?? ""] ?? "chair";
}

/** The seat waiting for the customer: green for men's services, pink with
 *  flowers for everyone else. Goes by the service and the salon, never by a guess
 *  about the customer. */
export function propForConfirmed({
  category,
  salonType,
  amenities,
}: {
  category?: string | null;
  salonType?: string | null;
  amenities?: string[] | null;
}): PropName {
  if (amenities?.includes("women_only")) return "celebrate";
  const forMen =
    amenities?.includes("men_only") ||
    category?.toLowerCase() === "barber" ||
    salonType === "Barbershop";
  return forMen ? "chair" : "celebrate";
}
