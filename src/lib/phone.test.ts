import { expect, it } from "vitest";

import { isRealNumber, isValidE164, isValidNational, telHref, toE164 } from "./phone";

it("stores an Algerian number the same way with or without its leading 0", () => {
  expect(toE164("+213", "0541 67 85 51")).toBe("+213541678551");
  expect(toE164("+213", "541678551")).toBe("+213541678551");
  expect(toE164("+213", "")).toBe("");
});

it("checks Algerian mobile numbers strictly, others loosely", () => {
  expect(isValidNational("+213", "0541678551")).toBe(true);
  expect(isValidNational("+213", "0141678551")).toBe(false);
  expect(isValidNational("+33", "612845679")).toBe(true);
  expect(isValidE164("0541678551")).toBe(false);
});

it("refuses numbers nobody has", () => {
  const madeUp = ["555555555", "555555551", "666666667", "0666666667", "512345678", "656565656"];
  for (const number of madeUp) {
    expect(isValidNational("+213", number)).toBe(false);
  }
  expect(isRealNumber("+213555555551")).toBe(false);
  expect(isRealNumber("+213550112233")).toBe(true);
  expect(isRealNumber("+213770707012")).toBe(true);
  expect(isValidNational("+213", "0555501234")).toBe(true);
});

it("builds a call link", () => {
  expect(telHref("+213 541 678 551")).toBe("tel:+213541678551");
  expect(telHref(" ")).toBeNull();
});
