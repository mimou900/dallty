import { describe, expect, it } from "vitest";

import { moveEnd, timesFor } from "./hours-pick";

const day = { from: "09:00", to: "19:00" };

describe("choosing hours", () => {
  it("moves only the end that was chosen", () => {
    expect(moveEnd(day, "from", 10 * 60)).toEqual({ from: "10:00", to: "19:00" });
    expect(moveEnd(day, "to", 20 * 60 + 15)).toEqual({ from: "09:00", to: "20:15" });
  });
  it("never ends before it starts", () => {
    expect(moveEnd(day, "from", 20 * 60)).toEqual({ from: "20:00", to: "21:00" });
    expect(moveEnd(day, "to", 9 * 60)).toEqual({ from: "09:00", to: "09:30" });
  });
  it("can end at midnight, and start late", () => {
    expect(moveEnd(day, "to", 24 * 60)).toEqual({ from: "09:00", to: "23:59" });
    expect(moveEnd(day, "from", 23 * 60 + 45)).toEqual({ from: "23:30", to: "23:59" });
  });
  it("offers only an end after the start, up to midnight", () => {
    const ends = timesFor("to", day);
    expect(ends[0]).toBe("09:30");
    expect(ends.at(-1)).toBe("23:59");
  });
  it("still shows an hour chosen before that is not on the half hour", () => {
    expect(timesFor("from", { from: "09:15", to: "19:00" })).toContain("09:15");
  });
  it("offers a break only inside the open hours", () => {
    const starts = timesFor("from", { from: "13:00", to: "14:00" }, day);
    expect([starts[0], starts.at(-1)]).toEqual(["09:00", "18:30"]);
  });
  it("keeps a break inside the open hours", () => {
    const lunch = { from: "13:00", to: "14:00" };
    expect(moveEnd(lunch, "from", 8 * 60, 9 * 60, 19 * 60).from).toBe("09:00");
    expect(moveEnd(lunch, "to", 22 * 60, 9 * 60, 19 * 60).to).toBe("19:00");
  });
});
