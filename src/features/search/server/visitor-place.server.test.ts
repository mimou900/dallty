import { describe, expect, it } from "vitest";
import { readSeen, writeSeen } from "./visitor-place.server";

describe("the wilayas a device looked at today", () => {
  const today = "2026-12-25";
  const kept = writeSeen([16, 25], today);

  it("comes back as it was written", () => {
    expect(readSeen(kept, today)).toEqual([16, 25]);
  });

  it("starts over the next day", () => {
    expect(readSeen(kept, "2026-12-26")).toEqual([]);
  });

  it("does not believe a list changed by hand", () => {
    expect(readSeen(kept.replace("16-25", "16"), today)).toEqual([]);
    expect(readSeen("nonsense", today)).toEqual([]);
    expect(readSeen(undefined, today)).toEqual([]);
  });
});
