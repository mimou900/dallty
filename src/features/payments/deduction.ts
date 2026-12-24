export type Deduction = { fixed_amount: number | null; percentage: number | null } | null;

/** What the salon keeps of a payout. Never more than the payout itself. */
export function deductionOf(earned: number, rule: Deduction): number {
  if (!rule) return 0;
  const wanted = rule.percentage !== null ? (earned * rule.percentage) / 100 : rule.fixed_amount;
  return Math.round(Math.min(earned, Math.max(0, Number(wanted ?? 0))) * 100) / 100;
}
