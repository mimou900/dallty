/** The ways to pay online. Same codes as in `payment_methods`. */
export const ONLINE_METHODS = ["edahabia_cib", "card"] as const;

export type OnlineMethod = (typeof ONLINE_METHODS)[number];

export function isOnlineMethod(value: unknown): value is OnlineMethod {
  return ONLINE_METHODS.some((method) => method === value);
}

/** Decimals of the currencies cards are charged in. One that is not here is not offered. */
const CARD_DECIMALS: Record<string, 2 | 3> = {
  EUR: 2,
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

/** The smallest unit cards are charged in: 1500 DZD is 150000, 12.5 TND is 12500. */
export function toMinorUnits(amount: number, currency: string): number {
  const decimals = CARD_DECIMALS[currency];
  if (!decimals) throw new Error("PAYMENT_CURRENCY");
  return Math.round(amount * 100) * (decimals === 3 ? 10 : 1);
}

const PAYABLE = ["unpaid", "payment_pending", "payment_failed", "partially_paid"];

/** A kept time, a request or a confirmed appointment. Paying is what makes the first two sure. */
export function canPayOnline(booking: { status: string; payment_status: string }): boolean {
  return (
    ["held", "pending", "confirmed"].includes(booking.status) &&
    PAYABLE.includes(booking.payment_status)
  );
}
