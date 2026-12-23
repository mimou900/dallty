import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { formatHourLabel, todayOpenStatus, todayWeekdayInTimezone } from "./business-hours";

const hours = { weekday: 3, opens_at: "09:00:00", closes_at: "18:00:00" };
const TZ = "Africa/Algiers"; // UTC+1 all year

describe("opening hours follow the salon's clock, not the visitor's", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());
  const at = (iso: string) => vi.setSystemTime(new Date(iso));

  it("is open from the first minute and closed at the last", () => {
    at("2026-12-23T08:00:00Z");
    expect(todayOpenStatus(hours, TZ)).toEqual({ open: true, closesAt: "18:00:00" });
    at("2026-12-23T17:00:00Z");
    expect(todayOpenStatus(hours, TZ)).toEqual({ open: false, opensAt: null });
  });

  it("says when it opens later today", () => {
    at("2026-12-23T07:59:00Z");
    expect(todayOpenStatus(hours, TZ)).toEqual({ open: false, opensAt: "09:00:00" });
  });

  it("is closed on a day without hours", () => {
    expect(todayOpenStatus(undefined, TZ)).toEqual({ open: false, opensAt: null });
  });

  it("changes day at the salon's midnight", () => {
    at("2026-12-23T23:30:00Z"); // already Thursday in Algiers
    expect(todayWeekdayInTimezone(TZ)).toBe(4);
  });

  it("writes hours on a 24-hour clock", () => {
    expect(formatHourLabel("9:5:00")).toBe("09:05");
  });
});
