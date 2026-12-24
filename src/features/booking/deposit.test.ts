import { expect, it } from "vitest";

import { depositOf } from "./deposit";

const rule = { percent: 30, minimum: 200 };

it("asks a part of the price, at least the minimum, never more than the price", () => {
  expect(depositOf(rule, 2000)).toBe(600);
  expect(depositOf(rule, 1501)).toBe(451);
  expect(depositOf(rule, 500)).toBe(200);
  expect(depositOf(rule, 150)).toBe(150);
  expect(depositOf(rule, 0)).toBe(0);
});
