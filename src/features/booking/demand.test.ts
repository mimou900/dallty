import { describe, expect, it } from "vitest";

import { weekDemand } from "@/features/booking/demand";

const week = (open: number[], total = 10) =>
  open.map((open_slots, i) => ({
    day: `2026-01-${String(i + 1).padStart(2, "0")}`,
    total_slots: total,
    open_slots,
    status: open_slots ? ("open" as const) : ("full" as const),
  }));

describe("weekDemand", () => {
  it("says nothing for a quiet salon, or a closed or unknown week", () => {
    expect(weekDemand(week([10, 9, 8, 9, 10, 9, 9, 10]), "2026-01-01")).toBeNull();
    expect(weekDemand([], "2026-01-01")).toBeNull();
    expect(weekDemand(week([0, 0, 0, 0, 0, 0, 0, 0]), "2026-01-01")).toBeNull();
    expect(weekDemand(week([1, 1, 1]), "2026-01-01")).toBeNull();
  });
  it("counts what is taken, without today", () => {
    expect(weekDemand(week([0, 3, 3, 3, 3, 3, 3, 3]), "2026-01-01")).toEqual({
      kind: "taken",
      percent: 70,
    });
    expect(weekDemand(week([0, 9, 9, 9, 9, 9, 9, 9]), "2026-01-01")).toBeNull();
  });
  it("prefers the last free days", () => {
    expect(weekDemand(week([5, 0, 0, 4, 0, 0, 2, 0]), "2026-01-01")).toEqual({
      kind: "days",
      left: 2,
    });
  });
});
