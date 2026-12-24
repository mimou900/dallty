import { describe, expect, it } from "vitest";
import { onlinePostings } from "./settlement";

const base = {
  amount: 2000,
  total: 2000,
  alreadyPaid: 0,
  commissionRate: 10,
  staffShare: (revenue: number) => revenue * 0.4,
  businessId: "salon",
  staffId: "pro",
  customerId: "client",
};

const balanced = (lines: ReturnType<typeof onlinePostings>) =>
  lines.reduce((sum, l) => sum + (l.direction === "debit" ? l.amount : -l.amount), 0);

const of = (lines: ReturnType<typeof onlinePostings>, account: string) =>
  lines
    .filter((l) => l.accountType === account)
    .reduce((sum, l) => sum + (l.direction === "credit" ? l.amount : -l.amount), 0);

describe("onlinePostings", () => {
  it("credits the salon, less the commission and the professional's share", () => {
    const lines = onlinePostings(base);
    expect(balanced(lines)).toBe(0);
    expect(of(lines, "business_balance")).toBe(1000);
    expect(of(lines, "dallty_revenue")).toBe(200);
    expect(of(lines, "staff_payable")).toBe(800);
  });

  it("never gives the professional more than the service brought in", () => {
    const lines = onlinePostings({ ...base, staffShare: () => 5000 });
    expect(balanced(lines)).toBe(0);
    expect(of(lines, "staff_payable")).toBe(1800);
    expect(of(lines, "business_balance")).toBe(0);
  });

  it("completes a deposit with the commission on the whole price", () => {
    const lines = onlinePostings({ ...base, amount: 1500, alreadyPaid: 500 });
    expect(balanced(lines)).toBe(0);
    expect(of(lines, "dallty_revenue")).toBe(200);
  });

  it("leaves the commission for the payment that completes the price", () => {
    const lines = onlinePostings({ ...base, total: 3000 });
    expect(of(lines, "dallty_revenue")).toBe(0);
    expect(of(lines, "business_balance")).toBe(2000);
  });

  it("owes a second payment back to the client, not to the salon", () => {
    const lines = onlinePostings({ ...base, alreadyPaid: 2000 });
    expect(balanced(lines)).toBe(0);
    expect(of(lines, "customer_balance")).toBe(2000);
    expect(of(lines, "business_balance")).toBe(0);
  });

  it("stays balanced with odd cents and no professional", () => {
    const lines = onlinePostings({ ...base, amount: 99.99, total: 99.99, staffId: null });
    expect(Math.abs(balanced(lines))).toBeLessThan(0.001);
  });
});
