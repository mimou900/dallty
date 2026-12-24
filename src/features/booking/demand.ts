import type { DayAvailability } from "@/features/booking/components/availability-calendar";

/** How taken the salon is in the coming week, or null when there is nothing worth saying. */
export type Demand = { kind: "taken"; percent: number } | { kind: "days"; left: 1 | 2 } | null;

const DAY = 86_400_000;

/**
 * Read from the salon's own calendar, never made up. Today does not count: its passed hours look
 * taken and nobody took them.
 */
export function weekDemand(days: DayAvailability[], today: string): Demand {
  const start = Date.parse(today);
  const week = days.filter((d) => {
    const from = Math.round((Date.parse(d.day) - start) / DAY);
    return from >= 1 && from <= 7 && d.status !== "closed" && d.total_slots > 0;
  });
  // Too few open days to speak of a week.
  if (week.length < 4) return null;
  const total = week.reduce((sum, d) => sum + d.total_slots, 0);
  const open = week.reduce((sum, d) => sum + d.open_slots, 0);
  const free = week.filter((d) => d.open_slots > 0).length;
  if (free === 1 || free === 2) return { kind: "days", left: free };
  const percent = Math.floor((1 - open / total) * 100);
  return free > 0 && percent >= 60 ? { kind: "taken", percent } : null;
}
