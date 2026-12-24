import { describe, expect, it } from "vitest";

import { closedParts, daysOf, sideBySide } from "./calendar-layout";

describe("calendar layout", () => {
  it("shows the days of each view", () => {
    const thursday = new Date(2026, 11, 24, 15);
    expect(daysOf("day", thursday)).toEqual([new Date(2026, 11, 24)]);
    expect(daysOf("3days", thursday)).toHaveLength(3);
    expect(daysOf("week", thursday)[0]).toEqual(new Date(2026, 11, 20));
    expect(daysOf("month", thursday)).toHaveLength(31);
  });

  it("puts appointments at the same time side by side", () => {
    const at = (from: number, to: number) => ({ from, to });
    expect(sideBySide([at(0, 60), at(60, 90)])).toEqual([
      { lane: 0, lanes: 1 },
      { lane: 0, lanes: 1 },
    ]);
    // The third one takes the place the first has left.
    expect(sideBySide([at(0, 30), at(0, 60), at(30, 60), at(60, 90)])).toEqual([
      { lane: 0, lanes: 2 },
      { lane: 1, lanes: 2 },
      { lane: 0, lanes: 2 },
      { lane: 0, lanes: 1 },
    ]);
  });

  it("finds the closed hours around the open ones", () => {
    expect(closedParts([{ from: 600, to: 720 }], 540, 780)).toEqual([
      { from: 540, to: 600 },
      { from: 720, to: 780 },
    ]);
    expect(closedParts([], 540, 780)).toEqual([{ from: 540, to: 780 }]);
    expect(closedParts(null, 540, 780)).toEqual([]);
  });
});
