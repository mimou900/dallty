import { describe, expect, it } from "vitest";

import { bookingErrorMessage, extractBookingErrorCode } from "./booking-errors";

describe("extractBookingErrorCode", () => {
  it("reads a plain code", () => {
    expect(extractBookingErrorCode(new Error("HOLD_EXPIRED"))).toBe("HOLD_EXPIRED");
  });
  it("unwraps a code that arrived as JSON", () => {
    expect(extractBookingErrorCode(new Error('{"message":"SLOT_UNAVAILABLE"}'))).toBe(
      "SLOT_UNAVAILABLE",
    );
  });
  it("only blames the connection when the request never left", () => {
    expect(extractBookingErrorCode(new TypeError("Failed to fetch"))).toBe("NETWORK_ERROR");
    expect(extractBookingErrorCode(new Error("Failed"))).toBe("Failed");
    expect(extractBookingErrorCode(undefined)).toBe("UNKNOWN_ERROR");
  });
});

it("never shows a raw server error to the customer", () => {
  expect(bookingErrorMessage("duplicate key value violates…", (key) => key)).toBe(
    "hold.error_generic",
  );
});
