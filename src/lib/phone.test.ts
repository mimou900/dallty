import { expect, it } from "vitest";

import { isValidE164, isValidNational, telHref, toE164 } from "./phone";

it("stores an Algerian number the same way with or without its leading 0", () => {
  expect(toE164("+213", "0541 67 85 51")).toBe("+213541678551");
  expect(toE164("+213", "541678551")).toBe("+213541678551");
  expect(toE164("+213", "")).toBe("");
});

it("checks Algerian mobile numbers strictly, others loosely", () => {
  expect(isValidNational("+213", "0541678551")).toBe(true);
  expect(isValidNational("+213", "0141678551")).toBe(false);
  expect(isValidNational("+33", "612345678")).toBe(true);
  expect(isValidE164("0541678551")).toBe(false);
});

it("builds a call link", () => {
  expect(telHref("+213 541 678 551")).toBe("tel:+213541678551");
  expect(telHref(" ")).toBeNull();
});
