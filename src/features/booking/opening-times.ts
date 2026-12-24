import type { BranchHoursRow } from "@/features/business/business-hours";
import type { DayAvailability } from "@/features/booking/components/availability-calendar";

/**
 * Days and times for a salon we list that has not joined Dallty. It has no calendar here, so
 * they come from its opening hours, and Dallty calls the salon about each request. A salon that
 * has joined never uses this file.
 */
const EVERY_DAY = { opens_at: "10:00", closes_at: "18:00" };
const STEP = 30;

const minutesOf = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + (m || 0);
};

/** The moment it is `minutes` after midnight on `day`, on a clock in `timezone`. */
function momentAt(day: string, minutes: number, timezone: string | null | undefined): Date {
  const utc = Date.parse(`${day}T00:00:00Z`) + minutes * 60_000;
  try {
    const there = new Date(utc).toLocaleString("sv-SE", { timeZone: timezone || "Africa/Algiers" });
    return new Date(utc - (Date.parse(`${there.replace(" ", "T")}Z`) - utc));
  } catch {
    return new Date(utc);
  }
}

export function openingSlots(
  day: string,
  hours: BranchHoursRow[] | undefined,
  timezone: string | null | undefined,
  now = new Date(),
): { slot: string; available: boolean }[] {
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  const row = hours?.length ? hours.find((h) => h.weekday === weekday) : EVERY_DAY;
  if (!row) return [];
  const opens = minutesOf(row.opens_at);
  const closes = minutesOf(row.closes_at);
  // Closing at midnight or later: stop at the end of the day.
  const end = closes > opens ? closes : 24 * 60;
  const slots = [];
  for (let at = opens; at + STEP <= end; at += STEP) {
    const moment = momentAt(day, at, timezone);
    if (moment > now) slots.push({ slot: moment.toISOString(), available: true });
  }
  return slots;
}

/** Is this a time the page offers? The server asks before writing a request down. */
export function isOpeningTime(
  startsAt: Date,
  hours: BranchHoursRow[] | undefined,
  timezone: string | null | undefined,
  now = new Date(),
): boolean {
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: timezone || "Africa/Algiers" }).format(
    startsAt,
  );
  return openingSlots(day, hours, timezone, now).some(
    ({ slot }) => Date.parse(slot) === startsAt.getTime(),
  );
}

/** No numbers of free places: we do not know them. */
export function openingDays(
  count: number,
  hours: BranchHoursRow[] | undefined,
  timezone: string | null | undefined,
  now = new Date(),
): DayAvailability[] {
  return Array.from({ length: count }, (_, i) => {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + i, 12);
    const day = [
      date.getFullYear(),
      String(date.getMonth() + 1).padStart(2, "0"),
      String(date.getDate()).padStart(2, "0"),
    ].join("-");
    const open = openingSlots(day, hours, timezone, now).length > 0;
    return { day, status: open ? "open" : "closed", open_slots: 0, total_slots: 0 };
  });
}
