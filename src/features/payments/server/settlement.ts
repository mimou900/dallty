import type { LedgerPosting } from "@/features/payments/server/ledger.server";

const cents = (n: number) => Math.round(n * 100) / 100;

/**
 * What a client's online payment means in the books. The money sits in Dallty's own account at
 * the provider, so the salon's balance is what Dallty owes it.
 *
 * Commission and the professional's share come once, on the whole price, with the payment that
 * completes it: the same rule as cash. Anything beyond the price belongs to the client.
 */
export function onlinePostings(p: {
  amount: number;
  total: number;
  alreadyPaid: number;
  commissionRate: number;
  staffShare: (revenue: number) => number;
  businessId: string;
  staffId: string | null;
  /** Who gets the extra. Never missing for an online payment, which needs an account. */
  customerId: string;
}): LedgerPosting[] {
  const due = cents(Math.max(0, p.total - p.alreadyPaid));
  const revenue = Math.min(p.amount, due);
  const completes = due > 0 && p.amount >= due;
  const commission = completes ? cents((p.total * p.commissionRate) / 100) : 0;
  // A fixed share can be more than a cheap service brings in: the salon cannot owe what never came.
  const share =
    completes && p.staffId ? cents(Math.min(p.staffShare(p.total), p.total - commission)) : 0;

  const line = (
    accountType: LedgerPosting["accountType"],
    accountRef: string,
    direction: LedgerPosting["direction"],
    amount: number,
    type: string,
  ): LedgerPosting => ({ accountType, accountRef, direction, amount: cents(amount), type });

  return [
    line("external_cash", p.businessId, "debit", p.amount, "online_received"),
    line("business_balance", p.businessId, "credit", revenue, "service_revenue"),
    line("customer_balance", p.customerId, "credit", p.amount - revenue, "overpayment"),
    line("business_balance", p.businessId, "debit", commission, "commission"),
    line("dallty_revenue", p.businessId, "credit", commission, "commission"),
    line("business_balance", p.businessId, "debit", share, "staff_earning"),
    line("staff_payable", p.staffId ?? p.businessId, "credit", share, "staff_earning"),
  ].filter((posting) => posting.amount > 0);
}
