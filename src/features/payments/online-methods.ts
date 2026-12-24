/** The ways to pay online. Same codes as in `payment_methods`. */
export const ONLINE_METHODS = ["edahabia_cib", "card"] as const;

export type OnlineMethod = (typeof ONLINE_METHODS)[number];

export function isOnlineMethod(value: unknown): value is OnlineMethod {
  return ONLINE_METHODS.some((method) => method === value);
}

/** Decimals of the currencies cards are charged in. One that is not here is not offered. */
const CARD_DECIMALS: Record<string, 2 | 3> = {
  DZD: 2,
  MAD: 2,
  AED: 2,
  SAR: 2,
  QAR: 2,
  EGP: 2,
  TND: 3,
  KWD: 3,
  BHD: 3,
  OMR: 3,
  JOD: 3,
};

/** SATIM, the network behind Edahabia and CIB, only knows dinars. */
export function takesCurrency(method: OnlineMethod, currency: string): boolean {
  return method === "card" ? currency in CARD_DECIMALS : currency === "DZD";
}

/** What Stripe counts in: 1500 DZD is 150000, 12.5 TND is 12500 (its last digit always 0). */
export function toMinorUnits(amount: number, currency: string): number {
  const decimals = CARD_DECIMALS[currency];
  if (!decimals) throw new Error("PAYMENT_CURRENCY");
  return Math.round(amount * 100) * (decimals === 3 ? 10 : 1);
}

const PAYABLE = ["unpaid", "payment_pending", "payment_failed", "partially_paid"];

/**
 * Only once the salon has said yes: money taken for an appointment that is then refused would
 * have to be sent back by hand.
 */
export function canPayOnline(booking: { status: string; payment_status: string }): boolean {
  return booking.status === "confirmed" && PAYABLE.includes(booking.payment_status);
}
