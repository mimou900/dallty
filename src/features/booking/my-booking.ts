import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";

// Real, customer-facing booking states this page can show — the DB enum also has
// `held`/`expired` (internal checkout-hold mechanics, see the query below) which
// never represent a booking a customer actually has, so they're excluded at the
// query level rather than merely hidden here.
export const STATUS_FILTERS = ["all", "confirmed", "pending", "cancelled", "completed"] as const;

export type StatusFilter = (typeof STATUS_FILTERS)[number];

export type BookingRow = {
  id: string;
  business_id: string;
  starts_at: string;
  ends_at: string;
  status: string;
  total_price: number;
  reference: string;
  discount_amount: number;
  original_price: number | null;
  payment_status: string;
  businesses: {
    name: string;
    slug: string;
    area: string;
    currency?: string;
    timezone?: string;
    address?: string | null;
    city?: string | null;
    maps_url?: string | null;
    phone?: string | null;
    image_url?: string | null;
    is_verified?: boolean;
  } | null;
  services: { id: string; name: string; duration_minutes: number; category: string } | null;
  staff: { id: string; full_name: string } | null;
};

export const PAYMENT_KEY: Record<string, NamespaceKeyMap["client"]> = {
  unpaid: "pay_unpaid",
  payment_pending: "pay_payment_pending",
  paid: "pay_paid",
  refunded: "pay_refunded",
  deposit_required: "pay_deposit_required",
  deposit_pending: "pay_deposit_pending",
  deposit_paid: "pay_deposit_paid",
};

export const PAYMENT_TONE: Record<string, string> = {
  paid: "bg-primary-surface text-foreground",
  deposit_paid: "bg-primary-surface text-foreground",
  refunded: "bg-muted text-muted-foreground",
  payment_pending: "bg-gold/25 text-foreground",
  deposit_pending: "bg-gold/25 text-foreground",
  deposit_required: "bg-gold/25 text-foreground",
  unpaid: "bg-secondary text-foreground",
};

/** A negative-outcome, terminal booking — no Reschedule/Cancel makes sense
 *  for either (brief §34). */
export function isTerminalNegative(status: string) {
  return status === "cancelled" || status === "no_show";
}

export function mapsHref(business: BookingRow["businesses"]) {
  if (!business) return null;
  if (business.maps_url) return business.maps_url;
  const q = [business.name, business.address, business.area, business.city]
    .filter(Boolean)
    .join(", ");
  if (!q) return null;
  // Directions, not a plain search — "Get directions" now explicitly promises
  // routing, not just a pin. Never fed a lat/lng here: this app's coordinates
  // are approximate map-display jitter (see wilaya-coords.ts), not a verified
  // exact location — using them for turn-by-turn navigation would be exactly
  // the false precision the brief prohibits (§11).
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`;
}
