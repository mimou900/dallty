import { describe, expect, it } from "vitest";

import { isSafePath } from "./next-path";

describe("isSafePath", () => {
  it.each(["/", "/bookings", "/business/amina?tab=book&service=1"])("accepts %s", (path) => {
    expect(isSafePath(path)).toBe(true);
  });

  it.each([
    null,
    undefined,
    "",
    "bookings",
    "https://evil.com",
    "//evil.com",
    "/\\evil.com",
    "/\t/evil.com",
    "javascript:alert(1)",
  ])("refuses %j", (path) => {
    expect(isSafePath(path)).toBe(false);
  });
});
