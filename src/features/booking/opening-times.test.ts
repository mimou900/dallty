import { describe, expect, it } from "vitest";

import { isOpeningTime, openingDays, openingSlots } from "./opening-times";

const ALGIERS = "Africa/Algiers";
/** Thursday 24 December 2026, 08:00 in Algiers. */
const now = new Date("2026-12-24T07:00:00Z");
const hours = [{ weekday: 4, opens_at: "09:00:00", closes_at: "11:00:00" }];

describe("times from the opening hours", () => {
  it("offers every half hour while the salon is open, on the salon's own clock", () => {
    expect(openingSlots("2026-12-24", hours, ALGIERS, now).map((s) => s.slot)).toEqual([
      "2026-12-24T08:00:00.000Z",
      "2026-12-24T08:30:00.000Z",
      "2026-12-24T09:00:00.000Z",
      "2026-12-24T09:30:00.000Z",
    ]);
  });

  it("leaves out times that have passed and days the salon is closed", () => {
    const later = new Date("2026-12-24T09:10:00Z");
    expect(openingSlots("2026-12-24", hours, ALGIERS, later)).toHaveLength(1);
    expect(openingSlots("2026-12-25", hours, ALGIERS, now)).toEqual([]);
    expect(openingDays(8, hours, ALGIERS, now).filter((d) => d.status === "open")).toHaveLength(2);
  });

  it("still offers times when the hours are unknown or run past midnight", () => {
    expect(openingSlots("2026-12-25", [], ALGIERS, now).length).toBeGreaterThan(10);
    const late = [{ weekday: 4, opens_at: "22:00", closes_at: "00:00" }];
    expect(openingSlots("2026-12-24", late, ALGIERS, now)).toHaveLength(4);
  });

  it("takes a request only for a time the page offers", () => {
    const at = (time: string) => isOpeningTime(new Date(time), hours, ALGIERS, now);
    expect(at("2026-12-24T08:30:00Z")).toBe(true);
    expect(at("2026-12-24T08:40:00Z")).toBe(false);
    expect(at("2026-12-24T10:00:00Z")).toBe(false);
    expect(at("2026-12-25T08:30:00Z")).toBe(false);
  });
});
