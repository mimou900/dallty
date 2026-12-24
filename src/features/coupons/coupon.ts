/** The rules of a coupon that the page and the server share. `claim_coupon` in the database
 *  applies the same price rule when the booking is made, and has the last word. */
export type Discount = { type: string; value: number };

/** Whole dinars, never more than the price itself. */
export function discountOf({ type, value }: Discount, price: number): number {
  const off = type === "percent" ? (price * value) / 100 : value;
  return Math.max(0, Math.min(price, Math.round(off)));
}

export const COUPON_PROBLEMS = [
  "COUPON_UNKNOWN",
  "COUPON_EXPIRED",
  "COUPON_USED_UP",
  "COUPON_ALREADY_USED",
  "COUPON_MIN_AMOUNT",
  "COUPON_OTHER_PERSON",
] as const;
export type CouponProblem = (typeof COUPON_PROBLEMS)[number];

export function couponProblemIn(message: string | undefined): CouponProblem | null {
  return COUPON_PROBLEMS.find((code) => message?.includes(code)) ?? null;
}

/** What people type: no spaces, no small letters. */
export const cleanCode = (text: string) =>
  text
    .toUpperCase()
    .replace(/[^A-Z0-9-]/g, "")
    .slice(0, 20);

/** Letters and numbers nobody mixes up when a code is read out loud. */
const CLEAR = "ACDEFHJKLMNPQRTUVWXY3479";
export function newCode(): string {
  const picks = crypto.getRandomValues(new Uint8Array(8));
  return Array.from(picks, (n) => CLEAR[n % CLEAR.length]).join("");
}
