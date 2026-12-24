import { describe, expect, it } from "vitest";

import { cleanCode, couponProblemIn, discountOf, newCode } from "./coupon";

describe("coupon", () => {
  it("takes a share or an amount, never more than the price", () => {
    expect(discountOf({ type: "percent", value: 15 }, 1250)).toBe(188);
    expect(discountOf({ type: "percent", value: 100 }, 1250)).toBe(1250);
    expect(discountOf({ type: "fixed", value: 500 }, 1250)).toBe(500);
    expect(discountOf({ type: "fixed", value: 5000 }, 1250)).toBe(1250);
    expect(discountOf({ type: "fixed", value: -5 }, 1250)).toBe(0);
  });

  it("reads codes the way people type them", () => {
    expect(cleanCode(" karim 20% ")).toBe("KARIM20");
    expect(newCode()).toMatch(/^[A-Z0-9]{8}$/);
  });

  it("finds the reason in a database message", () => {
    expect(couponProblemIn("COUPON_USED_UP")).toBe("COUPON_USED_UP");
    expect(couponProblemIn("BOOKING_LIMIT_DAY")).toBeNull();
  });
});
