import { expect, it } from "vitest";
import { canPayOnline, isOnlineMethod, takesCurrency, toMinorUnits } from "./online-methods";

it("lets a kept time, a request or an appointment be paid once, and nothing else", () => {
  for (const status of ["held", "pending", "confirmed"]) {
    expect(canPayOnline({ status, payment_status: "unpaid" })).toBe(true);
    expect(canPayOnline({ status, payment_status: "paid" })).toBe(false);
    expect(canPayOnline({ status, payment_status: "refunded" })).toBe(false);
  }
  expect(canPayOnline({ status: "cancelled", payment_status: "unpaid" })).toBe(false);
  expect(canPayOnline({ status: "expired", payment_status: "unpaid" })).toBe(false);
});

it("keeps Edahabia and CIB to dinars", () => {
  expect(takesCurrency("edahabia_cib", "DZD")).toBe(true);
  expect(takesCurrency("edahabia_cib", "TND")).toBe(false);
  expect(takesCurrency("card", "TND")).toBe(true);
  expect(takesCurrency("card", "SYP")).toBe(false);
});

it("counts in the currency's own small change", () => {
  expect(toMinorUnits(1500, "DZD")).toBe(150000);
  expect(toMinorUnits(12.5, "TND")).toBe(12500);
  expect(toMinorUnits(19.99, "AED")).toBe(1999);
  expect(() => toMinorUnits(5, "SYP")).toThrow("PAYMENT_CURRENCY");
});

it("knows its own methods only", () => {
  expect(isOnlineMethod("card")).toBe(true);
  expect(isOnlineMethod("salon")).toBe(false);
});
