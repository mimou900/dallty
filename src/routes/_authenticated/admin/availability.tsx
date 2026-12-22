import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { addDays, differenceInCalendarDays, format, startOfDay } from "date-fns";
import { ChevronRight, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { EmptyState } from "@/components/dallty/empty-state";
import {
  Choices,
  DeskHeader,
  ListLoading,
  LoadFailed,
  TimeSelect,
} from "@/components/desk/desk-ui";
import { useStaffBranch } from "@/components/desk/slot-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { Switch } from "@/components/ui/switch";
import { useDateFormat } from "@/hooks/use-date-format";
import { supabase } from "@/integrations/supabase/client";
import { useManagedStaff } from "@/lib/admin";
import { useAgenda, useDesk } from "@/lib/desk";
import { dateFnsLocaleFor, useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/availability")({
  validateSearch: (search: Record<string, unknown>): { staff?: string } => ({
    staff: typeof search.staff === "string" ? search.staff : undefined,
  }),
  head: () => ({ meta: [{ title: "Working hours — Dallty" }] }),
  component: HoursPage,
});

/** Saturday first, as the week runs in Algeria. 0 = Sunday, like the database. */
const WEEK = [6, 0, 1, 2, 3, 4, 5];
const BREAKS = ["Lunch", "Prayer", "Rest"] as const;
/** Any date falling on that weekday, to print its name in the reader's language. */
const sample = (weekday: number) => new Date(2024, 0, 7 + weekday);
const hm = (v: string) => v.slice(0, 5);
const dayKey = (d: Date) => format(d, "yyyy-MM-dd");
const dateOf = (key: string) => new Date(`${key}T00:00:00`);

type Pause = { label: string; starts_at: string; ends_at: string };
type Special = { from: string; to: string; ids: string[]; hours: string | null };

function useHours(staffId: string | null) {
  const branch = useStaffBranch(staffId);
  const branchId = branch.data ?? null;
  const query = useQuery({
    queryKey: ["desk-hours", staffId, branchId],
    enabled: Boolean(staffId && branchId),
    queryFn: async () => {
      const today = dayKey(new Date());
      const [week, breaks, off, special] = await Promise.all([
        supabase
          .from("staff_branch_schedules")
          .select("id, weekday, starts_at, ends_at")
          .eq("staff_id", staffId!)
          .eq("branch_id", branchId!)
          .order("starts_at"),
        supabase
          .from("staff_breaks")
          .select("id, weekday, label, starts_at, ends_at")
          .eq("staff_id", staffId!)
          .order("starts_at"),
        supabase
          .from("staff_time_off")
          .select("id, day, starts_at, ends_at")
          .eq("staff_id", staffId!)
          .gte("day", today)
          .order("day"),
        supabase
          .from("staff_branch_day_hours")
          .select("id, day, starts_at, ends_at")
          .eq("staff_id", staffId!)
          .eq("branch_id", branchId!)
          .gte("day", today)
          .order("day"),
      ]);
      for (const r of [week, breaks, off, special]) if (r.error) throw r.error;
      return {
        week: week.data ?? [],
        breaks: breaks.data ?? [],
        off: (off.data ?? []).filter((r) => !r.starts_at),
        special: special.data ?? [],
      };
    },
  });
  return { ...query, branchId, noBranch: branch.isSuccess && !branchId };
}

function HoursPage() {
  const { t } = useTranslation("desk");
  const fd = useDateFormat();
  const { business, isStaffOnly, isLoading } = useDesk();
  const staffQuery = useManagedStaff(business ? [business.id] : []);
  const staff = staffQuery.data ?? [];
  const navigate = Route.useNavigate();
  const wanted = Route.useSearch().staff;
  const staffId = staff.find((s) => s.id === wanted)?.id ?? staff[0]?.id ?? null;
  const hours = useHours(staffId);
  const [editing, setEditing] = useState<number | null>(null);
  const [dayOpen, setDayOpen] = useState(false);
  const [datesOpen, setDatesOpen] = useState(false);
  const queryClient = useQueryClient();
  const refresh = () => {
    for (const key of ["desk-hours", "slots", "admin-staff-day-rules", "admin-staff-schedules"])
      void queryClient.invalidateQueries({ queryKey: [key] });
  };

  // Days in a row read as one line: "12 – 18 August, day off".
  const special = useMemo(() => {
    const rows = [
      ...(hours.data?.off ?? []).map((r) => ({ id: r.id, day: r.day, hours: null })),
      ...(hours.data?.special ?? []).map((r) => ({
        id: r.id,
        day: r.day,
        hours: `${hm(r.starts_at)} – ${hm(r.ends_at)}`,
      })),
    ].sort((a, b) => a.day.localeCompare(b.day));
    const out: Special[] = [];
    for (const r of rows) {
      const last = out[out.length - 1];
      if (
        last &&
        last.hours === r.hours &&
        differenceInCalendarDays(dateOf(r.day), dateOf(last.to)) === 1
      ) {
        last.to = r.day;
        last.ids.push(r.id);
      } else out.push({ from: r.day, to: r.day, ids: [r.id], hours: r.hours });
    }
    return out;
  }, [hours.data]);

  const remove = useMutation({
    mutationFn: async (s: Special) => {
      const { error } = await supabase
        .from(s.hours ? "staff_branch_day_hours" : "staff_time_off")
        .delete()
        .in("id", s.ids);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("hours_saved"));
      refresh();
    },
    onError: () => toast.error(t("err_generic")),
  });

  if (isLoading || staffQuery.isPending) return <ListLoading />;
  if (!staffId) {
    return <EmptyState prop="chair" title={t("no_team")} subtitle={t("no_team_help")} />;
  }

  return (
    <>
      <DeskHeader title={t("nav_hours")} subtitle={t("hours_help")} />
      {!isStaffOnly && staff.length > 1 && (
        <Choices
          className="mb-5"
          label={t("with")}
          value={staffId}
          onChange={(id) => void navigate({ search: { staff: id }, replace: true })}
          options={staff.map((s) => ({ value: s.id, label: s.full_name }))}
        />
      )}

      {hours.isError || hours.noBranch ? (
        <LoadFailed onRetry={() => void hours.refetch()} />
      ) : hours.isPending ? (
        <ListLoading />
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-2">
          <section>
            <h2 className="text-h3 mb-3">{t("every_week")}</h2>
            <ul className="divide-y overflow-hidden rounded-3xl border bg-card">
              {WEEK.map((weekday) => {
                const rows = hours.data.week.filter((r) => r.weekday === weekday);
                const pauses = hours.data.breaks.filter((b) => b.weekday === weekday);
                return (
                  <li key={weekday}>
                    <button
                      type="button"
                      onClick={() => (setEditing(weekday), setDayOpen(true))}
                      className="flex min-h-16 w-full items-center gap-3 px-4 py-2 text-start hover:bg-secondary/60"
                    >
                      <span className="flex-1 font-semibold first-letter:uppercase">
                        {fd(sample(weekday), "EEEE")}
                      </span>
                      <span className="min-w-0 text-end">
                        {rows.length ? (
                          <bdi dir="ltr" className="tabular-nums">
                            {rows.map((r) => `${hm(r.starts_at)} – ${hm(r.ends_at)}`).join(", ")}
                          </bdi>
                        ) : (
                          <span className="text-muted-foreground">{t("closed")}</span>
                        )}
                        {rows.length > 0 &&
                          pauses.map((b) => (
                            <span key={b.id} className="block text-sm text-muted-foreground">
                              {breakLabel(t, b.label)}{" "}
                              <bdi dir="ltr" className="whitespace-nowrap tabular-nums">
                                {hm(b.starts_at)} – {hm(b.ends_at)}
                              </bdi>
                            </span>
                          ))}
                      </span>
                      <ChevronRight
                        aria-hidden
                        className="size-4 shrink-0 text-muted-foreground rtl:rotate-180"
                      />
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section>
            <h2 className="text-h3 mb-1">{t("days_off")}</h2>
            <p className="mb-3 text-muted-foreground">{t("days_off_help")}</p>
            {special.length > 0 && (
              <ul className="mb-3 divide-y rounded-3xl border bg-card">
                {special.map((s) => (
                  <li key={s.ids[0]} className="flex items-center gap-3 py-2 pe-2 ps-4">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold first-letter:uppercase">
                        {s.from === s.to
                          ? fd(dateOf(s.from), "EEEE d MMMM")
                          : `${fd(dateOf(s.from), "d MMM")} – ${fd(dateOf(s.to), "d MMM yyyy")}`}
                      </span>
                      <span className="text-muted-foreground">
                        {s.hours ? <bdi dir="ltr">{s.hours}</bdi> : t("day_off")}
                      </span>
                    </span>
                    <button
                      type="button"
                      aria-label={t("remove")}
                      disabled={remove.isPending}
                      onClick={() => remove.mutate(s)}
                      className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-secondary"
                    >
                      <Trash2 className="size-5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Button variant="outline" className="w-full" onClick={() => setDatesOpen(true)}>
              <Plus />
              {t("add_day_off")}
            </Button>
          </section>
        </div>
      )}

      {editing !== null && hours.data && hours.branchId && (
        <DaySheet
          key={`${staffId}-${editing}-${dayOpen}`}
          open={dayOpen}
          onOpenChange={setDayOpen}
          weekday={editing}
          staffId={staffId}
          branchId={hours.branchId}
          rows={hours.data.week}
          breaks={hours.data.breaks}
          onSaved={refresh}
        />
      )}
      {hours.branchId && (
        <DatesSheet
          key={`${staffId}-${datesOpen}`}
          open={datesOpen}
          onOpenChange={setDatesOpen}
          staffId={staffId}
          branchId={hours.branchId}
          onSaved={refresh}
        />
      )}
    </>
  );
}

function breakLabel(t: ReturnType<typeof useTranslation<"desk">>["t"], label: string) {
  const known = BREAKS.find((b) => b === label);
  return known ? t(`break_${known}`) : label;
}

/** One weekday: works or not, from when to when, breaks, and the same for other days. */
function DaySheet({
  open,
  onOpenChange,
  weekday,
  staffId,
  branchId,
  rows,
  breaks,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  weekday: number;
  staffId: string;
  branchId: string;
  rows: { id: string; weekday: number; starts_at: string; ends_at: string }[];
  breaks: (Pause & { id: string; weekday: number })[];
  onSaved: () => void;
}) {
  const { t } = useTranslation("desk");
  const fd = useDateFormat();
  const mine = rows.filter((r) => r.weekday === weekday);
  const [works, setWorks] = useState(mine.length > 0);
  const [start, setStart] = useState(mine[0] ? hm(mine[0].starts_at) : "09:00");
  const [end, setEnd] = useState(mine[0] ? hm(mine[mine.length - 1].ends_at) : "18:00");
  const [pauses, setPauses] = useState<Pause[]>(
    breaks
      .filter((b) => b.weekday === weekday)
      .map((b) => ({ label: b.label, starts_at: hm(b.starts_at), ends_at: hm(b.ends_at) })),
  );
  const [also, setAlso] = useState<number[]>([]);

  const problem = !works
    ? null
    : start >= end
      ? t("hours_wrong_order")
      : pauses.some((p) => p.starts_at >= p.ends_at || p.starts_at < start || p.ends_at > end)
        ? t("break_outside")
        : pauses.some((p, i) =>
              pauses.some((q, j) => j > i && p.starts_at < q.ends_at && q.starts_at < p.ends_at),
            )
          ? t("break_overlap")
          : null;

  const save = useMutation({
    mutationFn: async () => {
      const days = [weekday, ...also];
      const ok = ({ error }: { error: unknown }) => {
        if (error) throw error;
      };
      if (!works) {
        // Breaks stay, so opening the day again brings them back.
        const table = supabase.from("staff_branch_schedules").delete();
        ok(await table.eq("staff_id", staffId).eq("branch_id", branchId).in("weekday", days));
        return;
      }
      for (const day of days) {
        const [keep, ...extra] = rows.filter((r) => r.weekday === day);
        const times = { starts_at: start, ends_at: end };
        ok(
          keep
            ? await supabase.from("staff_branch_schedules").update(times).eq("id", keep.id)
            : await supabase
                .from("staff_branch_schedules")
                .insert({ staff_id: staffId, branch_id: branchId, weekday: day, ...times }),
        );
        if (extra.length)
          ok(
            await supabase
              .from("staff_branch_schedules")
              .delete()
              .in(
                "id",
                extra.map((r) => r.id),
              ),
          );
      }
      const old = breaks.filter((b) => days.includes(b.weekday)).map((b) => b.id);
      if (pauses.length)
        ok(
          await supabase
            .from("staff_breaks")
            .insert(
              days.flatMap((day) =>
                pauses.map((p) => ({ staff_id: staffId, branch_id: branchId, weekday: day, ...p })),
              ),
            ),
        );
      // New ones first: if the connection drops here, no break is ever lost.
      if (old.length) ok(await supabase.from("staff_breaks").delete().in("id", old));
    },
    onSuccess: () => {
      toast.success(t("hours_saved"));
      onOpenChange(false);
    },
    onError: () => toast.error(t("err_generic")),
    onSettled: onSaved,
  });

  const setPause = (i: number, patch: Partial<Pause>) =>
    setPauses((list) => list.map((p, j) => (j === i ? { ...p, ...patch } : p)));

  const name = fd(sample(weekday), "EEEE");
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={name.charAt(0).toUpperCase() + name.slice(1)}
      footer={
        <>
          {problem && (
            <p role="alert" className="mb-3 font-medium text-destructive">
              {problem}
            </p>
          )}
          <Button
            variant="lime"
            size="lg"
            className="w-full"
            disabled={Boolean(problem) || save.isPending}
            onClick={() => save.mutate()}
          >
            {save.isPending ? t("saving") : t("save")}
          </Button>
        </>
      }
    >
      <div className="space-y-6 pb-4">
        <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-2xl border px-4 font-semibold">
          {t("works_this_day")}
          <Switch checked={works} onCheckedChange={setWorks} />
        </label>

        {works && (
          <>
            <div className="flex gap-3">
              <TimeSelect id="day-start" label={t("from")} value={start} onChange={setStart} />
              <TimeSelect id="day-end" label={t("until")} value={end} onChange={setEnd} />
            </div>

            <div>
              <p className="mb-2 font-semibold">{t("breaks")}</p>
              {pauses.map((p, i) => (
                <div key={i} className="mb-3 rounded-2xl border p-3">
                  <div className="mb-3 flex items-center gap-2">
                    <select
                      aria-label={t("breaks")}
                      value={p.label}
                      onChange={(e) => setPause(i, { label: e.target.value })}
                      className="field"
                    >
                      {[...new Set([...BREAKS, p.label])].map((b) => (
                        <option key={b} value={b}>
                          {breakLabel(t, b)}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      aria-label={t("remove")}
                      onClick={() => setPauses((list) => list.filter((_, j) => j !== i))}
                      className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-secondary"
                    >
                      <Trash2 className="size-5" />
                    </button>
                  </div>
                  <div className="flex gap-3">
                    <TimeSelect
                      id={`break-start-${i}`}
                      label={t("from")}
                      value={p.starts_at}
                      onChange={(v) => setPause(i, { starts_at: v })}
                    />
                    <TimeSelect
                      id={`break-end-${i}`}
                      label={t("until")}
                      value={p.ends_at}
                      onChange={(v) => setPause(i, { ends_at: v })}
                    />
                  </div>
                </div>
              ))}
              <Button
                variant="outline"
                className="w-full"
                onClick={() =>
                  setPauses((list) => [
                    ...list,
                    { label: BREAKS[list.length ? 1 : 0], starts_at: "12:30", ends_at: "13:30" },
                  ])
                }
              >
                <Plus />
                {t("add_break")}
              </Button>
            </div>
          </>
        )}

        <div>
          <p className="mb-2 font-semibold">{t("same_for")}</p>
          <div className="flex flex-wrap gap-2">
            {WEEK.filter((d) => d !== weekday).map((d) => {
              const on = also.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setAlso((list) => (on ? list.filter((x) => x !== d) : [...list, d]))
                  }
                  className={cn(
                    "min-h-11 rounded-full border px-4 font-medium first-letter:uppercase",
                    on ? "border-primary bg-primary text-primary-foreground" : "bg-card",
                  )}
                >
                  {fd(sample(d), "EEEE")}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </ResponsiveSheet>
  );
}

/** One day or several in a row: off, or open at other times. */
function DatesSheet({
  open,
  onOpenChange,
  staffId,
  branchId,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  staffId: string;
  branchId: string;
  onSaved: () => void;
}) {
  const { t } = useTranslation("desk");
  const { lang } = useLocale();
  const fd = useDateFormat();
  const today = useMemo(() => startOfDay(new Date()), []);
  const [from, setFrom] = useState<Date>();
  const [to, setTo] = useState<Date>();
  const [kind, setKind] = useState<"off" | "hours">("off");
  const [start, setStart] = useState("09:00");
  const [end, setEnd] = useState("14:00");
  const last = to ?? from;

  const booked = useAgenda(from ?? today, addDays(last ?? today, 1));
  const clashes = from
    ? (booked.data ?? []).filter(
        (a) => a.staffId === staffId && (a.status === "pending" || a.status === "confirmed"),
      ).length
    : 0;

  const save = useMutation({
    mutationFn: async () => {
      if (!from || !last) return;
      const days = Array.from({ length: differenceInCalendarDays(last, from) + 1 }, (_, i) =>
        dayKey(addDays(from, i)),
      );
      // A date has one rule: the new one replaces whatever was there.
      const cleared = await Promise.all([
        supabase.from("staff_time_off").delete().eq("staff_id", staffId).in("day", days),
        supabase
          .from("staff_branch_day_hours")
          .delete()
          .eq("staff_id", staffId)
          .eq("branch_id", branchId)
          .in("day", days),
      ]);
      for (const r of cleared) if (r.error) throw r.error;
      const { error } =
        kind === "off"
          ? await supabase
              .from("staff_time_off")
              .insert(days.map((day) => ({ staff_id: staffId, day, reason: "" })))
          : await supabase.from("staff_branch_day_hours").insert(
              days.map((day) => ({
                staff_id: staffId,
                branch_id: branchId,
                day,
                starts_at: start,
                ends_at: end,
              })),
            );
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success(t("hours_saved"));
      onOpenChange(false);
    },
    onError: () => toast.error(t("err_generic")),
    onSettled: onSaved,
  });

  const wrong = kind === "hours" && start >= end;
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={t("add_day_off")}
      description={t("pick_days")}
      footer={
        <>
          {(wrong || clashes > 0) && (
            <p role="alert" className="mb-3 font-medium">
              {wrong ? t("hours_wrong_order") : t("days_have_appointments", { n: clashes })}
            </p>
          )}
          <Button
            variant="lime"
            size="lg"
            className="w-full"
            disabled={!from || wrong || save.isPending}
            onClick={() => save.mutate()}
          >
            {!from
              ? t("choose_day")
              : last && +last !== +from
                ? t("save_for", { when: `${fd(from, "d MMM")} – ${fd(last, "d MMM")}` })
                : t("save_for", { when: fd(from, "EEE d MMM") })}
          </Button>
        </>
      }
    >
      <div className="space-y-5 pb-4">
        <Choices
          label={t("days_off")}
          value={kind}
          onChange={setKind}
          options={[
            { value: "off", label: t("day_off") },
            { value: "hours", label: t("other_hours") },
          ]}
        />
        {kind === "hours" && (
          <div className="flex gap-3">
            <TimeSelect id="dates-start" label={t("from")} value={start} onChange={setStart} />
            <TimeSelect id="dates-end" label={t("until")} value={end} onChange={setEnd} />
          </div>
        )}
        <Calendar
          mode="range"
          locale={dateFnsLocaleFor(lang)}
          selected={from ? { from, to } : undefined}
          onSelect={(range) => (setFrom(range?.from), setTo(range?.to))}
          disabled={{ before: today }}
          max={62}
          className="mx-auto"
        />
      </div>
    </ResponsiveSheet>
  );
}
