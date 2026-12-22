/**
 * Dallty's own objects (public/props). Purely decorative: the words next to one always carry
 * the meaning. One object, one meaning, one place: see docs/UI_KIT.md before using one.
 * Menus, lists, buttons, filters and forms take icons (components/icons), never these.
 */
/** What kind of service. */
type CategoryProp =
  | "hair"
  | "barber"
  | "nails"
  | "makeup"
  | "skin"
  | "massage"
  | "spa"
  | "waxing"
  | "lashes"
  | "beauty";

/** What is happening on a page that has nothing else to show. */
type SceneProp =
  // customers
  | "celebrate" // the booking is confirmed (women, mixed)
  | "chair" // the booking is confirmed (men)
  | "no-bookings"
  | "no-results"
  | "no-saved"
  | "no-alerts"
  | "map"
  | "key" // sign in
  | "lost" // page not found
  | "shop-closed" // this salon is hidden or gone
  | "error"
  // salons
  | "shop" // open your salon with us
  | "opening" // your salon is online
  | "waiting" // we are checking it
  | "agenda" // the day
  | "free-day"
  | "price-list" // no services yet
  | "team"
  | "tools" // professionals sign up
  | "clients"
  | "calls"
  | "paid"
  | "purse" // no payments yet
  | "reviews";

export type PropName = CategoryProp | SceneProp;

/** New objects still being made: the closest one stands in until its own file is in public/props. */
const STAND_IN: Partial<Record<PropName, PropName>> = {
  beauty: "chair",
  key: "celebrate",
  lost: "no-results",
  "shop-closed": "shop",
  opening: "celebrate",
  waiting: "chair",
  agenda: "no-bookings",
  "free-day": "chair",
  "price-list": "skin",
  team: "chair",
  tools: "barber",
  clients: "no-alerts",
  calls: "no-alerts",
  paid: "celebrate",
  purse: "no-saved",
  reviews: "no-saved",
};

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
      src={`/props/${STAND_IN[name] ?? name}.webp`}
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
  "Beauty Salon": "beauty",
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
  return CATEGORY_PROPS[defaultName] ?? "beauty";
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
  return SERVICE_PROPS[category?.toLowerCase() ?? ""] ?? "beauty";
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
