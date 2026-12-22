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
