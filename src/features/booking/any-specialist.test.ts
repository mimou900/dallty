import { expect, it } from "vitest";

import { freeAt, lookupLimit, mergeDays, mergeSlots } from "./any-specialist";

const at = (h: string, available = true) => ({ slot: `2026-12-28T${h}:00+00:00`, available });

it("shows a time as free when anyone is free", () => {
  expect(
    mergeSlots([
      [at("10:00", false), at("11:00")],
      [at("10:00"), at("09:00", false)],
    ]),
  ).toEqual([at("09:00", false), at("10:00"), at("11:00")]);
});

it("shows a day as open when one person is open, and adds up the times", () => {
  const day = (status: string, open_slots: number) => ({
    day: "2026-12-28",
    status,
    open_slots,
    total_slots: 10,
  });
  expect(mergeDays([[day("full", 0)], [day("open", 6)], [day("closed", 0)]])).toEqual([
    { day: "2026-12-28", status: "open", open_slots: 6, total_slots: 30 },
  ]);
});

it("only gives an appointment to someone working and free, least busy first", () => {
  const people = [
    { staffId: "off", slots: [] },
    { staffId: "taken", slots: [at("10:00", false), at("11:00")] },
    { staffId: "busy", slots: [at("10:00")] },
    { staffId: "calm", slots: [at("10:00"), at("11:00")] },
  ];
  expect(freeAt(people, new Date("2026-12-28T10:00:00Z"))).toEqual(["calm", "busy"]);
  expect(freeAt(people, new Date("2026-12-28T12:00:00Z"))).toEqual([]);
});

it("allows fewer lookups when each covers a whole team", () => {
  expect([1, 5, 10, 40].map(lookupLimit)).toEqual([120, 120, 60, 20]);
});
