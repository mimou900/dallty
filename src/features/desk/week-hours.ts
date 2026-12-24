import type { Hours } from "@/features/desk/components/opening-hours-editor";
import { supabase } from "@/integrations/supabase/client";

type Row = { id: string; weekday: number; starts_at: string; ends_at: string };
export type SavedWeek = { branchId: string; shifts: Row[]; breaks: Row[] };

const hm = (time: string) => time.slice(0, 5);

/** What is saved, as the seven days of the page. Two shifts on a day read as one with a break. */
export function toWeek({ shifts, breaks }: SavedWeek): Hours[] {
  return Array.from({ length: 7 }, (_, weekday) => {
    const mine = shifts.filter((s) => s.weekday === weekday);
    const pause = breaks.find((b) => b.weekday === weekday);
    const last = mine.at(-1);
    return {
      weekday,
      is_closed: !mine.length,
      opens_at: mine[0] ? hm(mine[0].starts_at) : "09:00",
      closes_at: last ? hm(last.ends_at) : "19:00",
      pause: pause
        ? { from: hm(pause.starts_at), to: hm(pause.ends_at) }
        : mine.length > 1
          ? { from: hm(mine[0].ends_at), to: hm(mine[1].starts_at) }
          : null,
    };
  });
}

/** Writes only the days that are different, together. */
export async function saveWeek(staffId: string, saved: SavedWeek, week: Hours[]) {
  const before = toWeek(saved);
  const jobs: PromiseLike<{ error: unknown }>[] = [];
  const addShifts: (Omit<Row, "id"> & { staff_id: string; branch_id: string })[] = [];
  const addBreaks: ((typeof addShifts)[number] & { label: string })[] = [];
  const gone = { staff_branch_schedules: [] as string[], staff_breaks: [] as string[] };
  // The days that get the same hours are written in one go.
  const same = new Map<
    string,
    { table: "staff_branch_schedules" | "staff_breaks"; from: string; to: string; ids: string[] }
  >();
  const set = (
    table: "staff_branch_schedules" | "staff_breaks",
    id: string,
    from: string,
    to: string,
  ) => {
    const key = `${table} ${from} ${to}`;
    const group = same.get(key) ?? { table, from, to, ids: [] };
    group.ids.push(id);
    same.set(key, group);
  };

  for (const day of week) {
    const old = before[day.weekday];
    const shifts = saved.shifts.filter((s) => s.weekday === day.weekday);
    const breaks = saved.breaks.filter((b) => b.weekday === day.weekday);
    const row = (starts_at: string, ends_at: string) => ({
      staff_id: staffId,
      branch_id: saved.branchId,
      weekday: day.weekday,
      starts_at,
      ends_at,
    });
    const pauseChanged = old.pause?.from !== day.pause?.from || old.pause?.to !== day.pause?.to;
    if (day.is_closed) {
      if (!old.is_closed) gone.staff_branch_schedules.push(...shifts.map((s) => s.id));
      continue;
    }
    if (old.is_closed) addShifts.push(row(day.opens_at, day.closes_at));
    else if (
      old.opens_at !== day.opens_at ||
      old.closes_at !== day.closes_at ||
      (shifts.length > 1 && pauseChanged)
    ) {
      set("staff_branch_schedules", shifts[0].id, day.opens_at, day.closes_at);
      gone.staff_branch_schedules.push(...shifts.slice(1).map((s) => s.id));
    }
    // Shifts put together leave their gap as a break.
    const joined =
      shifts.length > 1 && (old.opens_at !== day.opens_at || old.closes_at !== day.closes_at);
    if (!pauseChanged && !(joined && !breaks.length)) continue;
    if (!day.pause) gone.staff_breaks.push(...breaks.map((b) => b.id));
    else if (breaks.length) set("staff_breaks", breaks[0].id, day.pause.from, day.pause.to);
    else addBreaks.push({ ...row(day.pause.from, day.pause.to), label: "Break" });
  }

  // Shifts that go are taken away first: two on the same hours would clash with the joined one.
  for (const table of ["staff_branch_schedules", "staff_breaks"] as const) {
    if (!gone[table].length) continue;
    const { error } = await supabase.from(table).delete().in("id", gone[table]);
    if (error) throw error;
  }
  for (const { table, from, to, ids } of same.values())
    jobs.push(supabase.from(table).update({ starts_at: from, ends_at: to }).in("id", ids));
  if (addShifts.length) jobs.push(supabase.from("staff_branch_schedules").insert(addShifts));
  if (addBreaks.length) jobs.push(supabase.from("staff_breaks").insert(addBreaks));
  for (const { error } of await Promise.all(jobs)) if (error) throw error;
}
