/** The ways to pay online. Same codes as in `payment_methods`. */
export const ONLINE_METHODS = ["edahabia_cib", "card"] as const;

export type OnlineMethod = (typeof ONLINE_METHODS)[number];

export function isOnlineMethod(value: unknown): value is OnlineMethod {
  return ONLINE_METHODS.some((method) => method === value);
}

/** SATIM, the network behind Edahabia and CIB, only knows dinars. */
export function takesCurrency(method: OnlineMethod, currency: string): boolean {
  return method === "card" || currency === "DZD";
}

const PAYABLE = ["unpaid", "payment_pending", "payment_failed", "partially_paid"];

/**
 * Only once the salon has said yes: money taken for an appointment that is then refused would
 * have to be sent back by hand.
 */
export function canPayOnline(booking: { status: string; payment_status: string }): boolean {
  return booking.status === "confirmed" && PAYABLE.includes(booking.payment_status);
}
