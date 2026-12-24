import { expect, it } from "vitest";
import { canPayOnline, isOnlineMethod, takesCurrency } from "./online-methods";

it("lets a confirmed, unpaid booking be paid, and nothing else", () => {
  expect(canPayOnline({ status: "confirmed", payment_status: "unpaid" })).toBe(true);
  expect(canPayOnline({ status: "pending", payment_status: "unpaid" })).toBe(false);
  expect(canPayOnline({ status: "cancelled", payment_status: "unpaid" })).toBe(false);
  expect(canPayOnline({ status: "confirmed", payment_status: "paid" })).toBe(false);
  expect(canPayOnline({ status: "confirmed", payment_status: "refunded" })).toBe(false);
});

it("keeps Edahabia and CIB to dinars", () => {
  expect(takesCurrency("edahabia_cib", "DZD")).toBe(true);
  expect(takesCurrency("edahabia_cib", "TND")).toBe(false);
  expect(takesCurrency("card", "TND")).toBe(true);
});

it("knows its own methods only", () => {
  expect(isOnlineMethod("card")).toBe(true);
  expect(isOnlineMethod("salon")).toBe(false);
});
