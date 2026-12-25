import { describe, expect, it } from "vitest";
import { picture } from "./pictures";

describe("the address of a picture", () => {
  it("is the bucket's for the pictures of the site", () => {
    const there = "https://img.dallty.com/salons/a-1.webp";
    expect(picture("/salons/a-1.webp", true)).toBe(there);
    expect(picture("https://www.dallty.com/salons/a-1.webp", true)).toBe(there);
    expect(picture(there, true)).toBe(there);
  });

  it("stays the same for any other picture, and without the bucket", () => {
    for (const other of ["https://example.test/salons/a.webp", "blob:x", "/icon-192.png"]) {
      expect(picture(other, true)).toBe(other);
    }
    expect(picture("/salons/a-1.webp", false)).toBe("/salons/a-1.webp");
  });
});
