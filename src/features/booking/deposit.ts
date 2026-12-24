/** Why a client has to pay something first, until when, and how much of the price. */
export type DepositRule = {
  reason: "today" | "month" | "absent";
  until: string;
  percent: number;
  minimum: number;
};

/** What to pay now, in whole dinars. Never more than the price; nothing when there is no price. */
export function depositOf(rule: Pick<DepositRule, "percent" | "minimum">, price: number): number {
  if (price <= 0) return 0;
  return Math.min(price, Math.max(rule.minimum, Math.ceil((price * rule.percent) / 100)));
}
