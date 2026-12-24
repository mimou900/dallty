import { expect, it } from "vitest";

import { deductionOf } from "./deduction";

it("takes off a fixed amount or a part, and never more than was earned", () => {
  expect(deductionOf(10_000, null)).toBe(0);
  expect(deductionOf(10_000, { fixed_amount: 2500, percentage: null })).toBe(2500);
  expect(deductionOf(1_000, { fixed_amount: 2500, percentage: null })).toBe(1000);
  expect(deductionOf(999, { fixed_amount: null, percentage: 15 })).toBe(149.85);
});
