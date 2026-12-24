import { addDays, startOfDay, startOfMonth, endOfMonth } from "date-fns";

export const VIEWS = ["day", "3days", "week", "month"] as const;
export type CalendarView = (typeof VIEWS)[number];

/** The days a view shows. The week starts on Sunday, as it does for work in Algeria. */
export function daysOf(view: CalendarView, day: Date): Date[] {
  const run = (from: Date, count: number) =>
    Array.from({ length: count }, (_, i) => addDays(from, i));
  if (view === "week") return run(addDays(startOfDay(day), -day.getDay()), 7);
  if (view === "month") return run(startOfMonth(day), endOfMonth(day).getDate());
  return run(startOfDay(day), view === "3days" ? 3 : 1);
}

export type Span = { from: number; to: number };

/** Appointments at the same time stand side by side: which place each has, out of how many. */
export function sideBySide(spans: Span[]): { lane: number; lanes: number }[] {
  const out = spans.map(() => ({ lane: 0, lanes: 1 }));
  const order = spans.map((_, i) => i).sort((a, b) => spans[a].from - spans[b].from || a - b);
  let group: number[] = [];
  let ends: number[] = [];
  const close = () => {
    for (const i of group) out[i].lanes = ends.length;
    group = [];
    ends = [];
  };
  for (const i of order) {
    if (group.length && Math.max(...ends) <= spans[i].from) close();
    const free = ends.findIndex((end) => end <= spans[i].from);
    const lane = free < 0 ? ends.length : free;
    ends[lane] = spans[i].to;
    out[i].lane = lane;
    group.push(i);
  }
  close();
  return out;
}

/** What is left of the day around someone's hours. */
export function closedParts(shifts: Span[] | null, first: number, last: number): Span[] {
  if (!shifts) return [];
  const out: Span[] = [];
  let cursor = first;
  for (const { from, to } of [...shifts].sort((a, b) => a.from - b.from)) {
    if (from > cursor) out.push({ from: cursor, to: from });
    cursor = Math.max(cursor, to);
  }
  if (cursor < last) out.push({ from: cursor, to: last });
  return out;
}

/** One colour per person, the same everywhere in the calendar. Dark text reads on all of them. */
const COLORS = [
  "#a5dff8",
  "#ffc9a8",
  "#c9c2ff",
  "#a9e9c5",
  "#ffc2dc",
  "#ffe08a",
  "#9be5e0",
  "#e3c9f5",
];
export const colorAt = (index: number) => COLORS[Math.max(0, index) % COLORS.length];
