import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { readPendingBooking, savePendingBooking } from "./pending-booking";

const booking = {
  businessId: "amina",
  serviceId: "s1",
  staffId: "p1",
  day: "2026-12-24",
  slot: "2026-12-24T10:00:00Z",
  step: 4,
};

beforeEach(() => {
  const data = new Map<string, string>();
  vi.stubGlobal("window", {
    localStorage: {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    },
  });
  vi.useFakeTimers({ now: new Date("2026-12-24T09:30:00Z") });
  savePendingBooking(booking);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("brings a booking back after a refresh, for the same salon only", () => {
  expect(readPendingBooking("amina")).toMatchObject(booking);
  expect(readPendingBooking("other")).toBeNull();
});

it("forgets a time that has passed but keeps the rest", () => {
  vi.setSystemTime(new Date("2026-12-24T10:15:00Z"));
  expect(readPendingBooking("amina")).toMatchObject({ slot: null, serviceId: "s1" });
});

it("drops a booking left for more than an hour", () => {
  vi.setSystemTime(new Date("2026-12-24T10:31:00Z"));
  expect(readPendingBooking("amina")).toBeNull();
});
