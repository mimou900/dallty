/** "Any professional": the salon gives the appointment to whoever is free. The default choice. */
export const ANY_SPECIALIST = "any";

/** The calendar of a salon without a team, in the salon's own name. Not a person to show. */
export const isSalonCalendar = (member: { full_name: string }, salonName: string) =>
  member.full_name.trim() === salonName.trim();

type Day = { day: string; status: string; open_slots: number; total_slots: number };
type Slot = { slot: string; available: boolean };

/** Best first: a day is as open as the freest person on it. */
const DAY_ORDER = ["open", "limited", "full", "timeoff", "closed"];
const rank = (status: string) => {
  const at = DAY_ORDER.indexOf(status);
  return at < 0 ? DAY_ORDER.length : at;
};

/** Several people's days as one calendar. */
export function mergeDays<T extends Day>(people: T[][]): T[] {
  const days = new Map<string, T>();
  for (const row of people.flat()) {
    const seen = days.get(row.day);
    days.set(
      row.day,
      seen
        ? {
            ...(rank(row.status) < rank(seen.status) ? row : seen),
            open_slots: Number(seen.open_slots) + Number(row.open_slots),
            total_slots: Number(seen.total_slots) + Number(row.total_slots),
          }
        : row,
    );
  }
  return [...days.values()].sort((a, b) => a.day.localeCompare(b.day));
}

/** Several people's times as one list: a time is free when anyone is free. */
export function mergeSlots<T extends Slot>(people: T[][]): T[] {
  const slots = new Map<string, T>();
  for (const row of people.flat()) {
    const seen = slots.get(row.slot);
    if (!seen || (row.available && !seen.available)) slots.set(row.slot, row);
  }
  return [...slots.values()].sort((a, b) => Date.parse(a.slot) - Date.parse(b.slot));
}

/** Lookups allowed per visitor in ten minutes: fewer when one lookup covers a whole team. */
export const lookupLimit = (people: number) =>
  Math.min(120, Math.max(20, Math.floor(600 / Math.max(people, 1))));

/** Who can take this time, the person with the most free time that day first. */
export function freeAt(people: { staffId: string; slots: Slot[] }[], startsAt: Date): string[] {
  return people
    .filter((p) => p.slots.some((s) => s.available && Date.parse(s.slot) === startsAt.getTime()))
    .map((p) => ({ id: p.staffId, free: p.slots.filter((s) => s.available).length }))
    .sort((a, b) => b.free - a.free || a.id.localeCompare(b.id))
    .map((p) => p.id);
}
