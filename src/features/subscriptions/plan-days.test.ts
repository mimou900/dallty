import { describe, expect, it } from "vitest";

import { daysLeft, freeMonthsOf, planIsOver, quotePlan, roomOf, type PlanState } from "./plan-days";

const now = new Date("2027-01-10T12:00:00Z");
const day = (n: number) => new Date(now.getTime() + n * 86_400_000).toISOString();
const sub = (over: Partial<PlanState> = {}): PlanState => ({
  plan_key: "starter",
  status: "active",
  current_period_start: day(-10),
  current_period_end: day(20),
  cancel_at_period_end: false,
  plan: { monthly_price: 1500, grace_period_days: 3 },
  ...over,
});
const starter = { plan_key: "starter", monthly_price: 1500, yearly_price: 15000 };
const pro = { plan_key: "professional", monthly_price: 2500, yearly_price: 25000 };

describe("quotePlan", () => {
  it("keeps the free days of a trial", () => {
    const quote = quotePlan(
      sub({ status: "trialing", current_period_end: day(5) }),
      pro,
      "monthly",
      null,
      now,
    );
    expect(quote).toMatchObject({ amount: 2500, start: day(5) });
  });

  it("starts today when the last days are over", () => {
    const quote = quotePlan(sub({ current_period_end: day(-2) }), starter, "yearly", null, now);
    expect(quote).toMatchObject({ amount: 15000, start: now.toISOString() });
    expect(quote?.end).toBe("2028-01-10T12:00:00.000Z");
  });

  it("adds the same plan after the days already paid", () => {
    expect(quotePlan(sub(), starter, "monthly", null, now)?.start).toBe(day(20));
  });

  it("takes the unused days off a bigger plan", () => {
    const paid = { amount: 1500, period_start: day(-10), period_end: day(20) };
    expect(quotePlan(sub(), pro, "monthly", paid, now)).toMatchObject({
      amount: 1500,
      credit: 1000,
      start: now.toISOString(),
    });
  });

  it("makes a smaller plan wait until the last week", () => {
    const big = sub({
      plan_key: "professional",
      plan: { monthly_price: 2500, grace_period_days: 3 },
    });
    const paid = { amount: 2500, period_start: day(-10), period_end: day(20) };
    expect(quotePlan(big, starter, "monthly", paid, now)).toBeNull();
    const soon = { ...big, current_period_end: day(6) };
    expect(quotePlan(soon, starter, "monthly", paid, now)?.start).toBe(day(6));
  });

  it("gives the first months at the small price, once and after the free days", () => {
    const trial = sub({ status: "trialing", current_period_end: day(5) });
    const offer = { price: 100, months: 3 };
    expect(quotePlan(trial, starter, "monthly", null, now, offer)).toMatchObject({
      amount: 300,
      start: day(5),
      end: "2027-04-15T12:00:00.000Z",
      intro: offer,
    });
    expect(quotePlan(trial, starter, "yearly", null, now, offer)).toMatchObject({
      amount: 15000,
      intro: null,
    });
    const paid = { amount: 1500, period_start: day(-10), period_end: day(20) };
    expect(quotePlan(sub(), starter, "monthly", paid, now, offer)).toMatchObject({
      amount: 1500,
      intro: null,
    });
  });

  it("ends a month later on a day that exists", () => {
    const at = new Date("2027-01-31T10:00:00Z");
    const quote = quotePlan(sub({ current_period_end: null }), starter, "monthly", null, at);
    expect(quote?.end).toBe("2027-02-28T10:00:00.000Z");
  });
});

describe("the offer for new salons", () => {
  it("is two free months, then one month at the small price", () => {
    const trial = sub({ status: "trialing", current_period_end: day(60) });
    const offer = { price: 450, months: 1 };
    expect(quotePlan(trial, starter, "monthly", null, now, offer)).toMatchObject({
      amount: 450,
      start: day(60),
      end: "2027-04-11T12:00:00.000Z",
    });
    expect(freeMonthsOf(60)).toBe(2);
    expect(freeMonthsOf(14)).toBeNull();
    expect(freeMonthsOf(0)).toBeNull();
  });

  it("has room for bookings until the limit, and always once paid", () => {
    expect(roomOf({ used: 79, allowed: 100 })).toBe("free");
    expect(roomOf({ used: 80, allowed: 100 })).toBe("near");
    expect(roomOf({ used: 100, allowed: 100 })).toBe("full");
    expect(roomOf({ used: 900, allowed: null })).toBeNull();
  });
});

describe("planIsOver", () => {
  it("gives days of grace, except to someone who stopped", () => {
    const at = now.getTime();
    expect(planIsOver(sub(), at)).toBe(false);
    expect(planIsOver(sub({ current_period_end: day(-2) }), at)).toBe(false);
    expect(planIsOver(sub({ current_period_end: day(-4) }), at)).toBe(true);
    expect(planIsOver(sub({ current_period_end: day(-1), cancel_at_period_end: true }), at)).toBe(
      true,
    );
  });

  it("keeps the days of grace after the nightly job marked it as expired", () => {
    const ended = (days: number) =>
      planIsOver(sub({ status: "expired", current_period_end: day(-days) }), now.getTime());
    expect(ended(1)).toBe(false);
    expect(ended(4)).toBe(true);
  });

  it("never ends a free plan", () => {
    const free = sub({
      current_period_end: day(-90),
      plan: { monthly_price: 0, grace_period_days: 3 },
    });
    expect(planIsOver(free, now.getTime())).toBe(false);
  });

  it("counts the days left", () => {
    expect(daysLeft(sub({ current_period_end: day(3) }), now.getTime())).toBe(3);
    expect(daysLeft(sub({ current_period_end: day(-1) }), now.getTime())).toBe(-1);
  });
});
