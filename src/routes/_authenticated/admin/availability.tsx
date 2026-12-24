import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Copy, Plus, X } from "@/components/icons";
import { toast } from "sonner";

import { ListSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useAuth } from "@/features/auth/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { dayFromKey, dayKey, HALF_HOURS, timeList, useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { cn } from "@/lib/utils";
import { FRIDAY, HourIdeas } from "@/features/desk/components/opening-hours-editor";
import { asOptions, SelectField } from "@/components/shared/select-field";

export const Route = createFileRoute("/_authenticated/admin/availability")({
  validateSearch: (search: Record<string, unknown>): { staff?: string } => ({
    staff: typeof search.staff === "string" ? search.staff : undefined,
  }),
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: HoursPage,
});

type DeskKey = NamespaceKeyMap["desk"];

const OPENING = { starts_at: "09:00", ends_at: "19:00" };
const WEEK = [0, 1, 2, 3, 4, 5, 6];
/** 1 February 2026 is a Sunday: a date to read each weekday's name from. */
const weekdayDate = (weekday: number) => new Date(2026, 1, 1 + weekday);
const hm = (v: string) => v.slice(0, 5);

/** One week on one page: switch a day on, pick from and to. It saves by itself. */
function HoursPage() {
  const { staff: staffParam } = Route.useSearch();
  const { t } = useTranslation("desk");
  const { user, primaryRole } = useAuth();
  const [chosen, setChosen] = useState<string | null>(staffParam ?? null);

  const team = useQuery({
    queryKey: ["manageable-staff", user?.id, primaryRole],
    enabled: Boolean(user),
    queryFn: async () => {
      let query = supabase
        .from("staff")
        .select("id, full_name, businesses(name)")
        .order("full_name");
      if (primaryRole === "specialist") query = query.eq("user_id", user!.id);
      else if (primaryRole !== "admin" && primaryRole !== "super_admin") {
        const { data: owned, error } = await supabase
          .from("businesses")
          .select("id")
          .eq("owner_id", user!.id);
        if (error) throw error;
        const ids = (owned ?? []).map((b) => b.id);
        query = ids.length
          ? query.or(`user_id.eq.${user!.id},business_id.in.(${ids.join(",")})`)
          : query.eq("user_id", user!.id);
      }
      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
  });

  const people = team.data ?? [];
  const staffId = people.find((p) => p.id === chosen)?.id ?? people[0]?.id ?? null;

  if (team.isLoading) return <ListSkeleton />;
  if (!staffId)
    return <p className="py-8 text-center text-lg">{t(team.isError ? "load_error" : "no_team")}</p>;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {people.length > 1 && (
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {people.map((p) => (
            <button
              key={p.id}
              type="button"
              aria-pressed={p.id === staffId}
              onClick={() => setChosen(p.id)}
              className={cn(
                "press min-h-12 shrink-0 rounded-2xl border px-4 font-semibold",
                p.id === staffId ? "border-primary bg-primary text-primary-foreground" : "bg-card",
              )}
            >
              {/* The same person everywhere, so it is the salon that says which hours these are. */}
              {primaryRole === "specialist" ? p.businesses?.name : p.full_name}
            </button>
          ))}
        </div>
      )}
      <Week key={staffId} staffId={staffId} />
    </div>
  );
}

function TimeSelect({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  return (
    <SelectField
      label={label}
      value={value}
      disabled={disabled}
      onChange={onChange}
      options={asOptions(timeList(value))}
      className="h-14 text-lg font-semibold tabular-nums"
      wrapperClassName="flex-1"
    />
  );
}

function Week({ staffId }: { staffId: string }) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<{ weekday: number; key: DeskKey } | null>(null);
  const [opened, setOpened] = useState<number | null>(null);
  const today = dayKey(new Date());

  const query = useQuery({
    queryKey: ["staff-week", staffId, today],
    queryFn: async () => {
      const { data: primary, error } = await supabase
        .from("staff_branches")
        .select("branch_id")
        .eq("staff_id", staffId)
        .eq("is_primary", true)
        .single();
      if (error) throw error;
      const branchId = primary.branch_id;
      const [shifts, breaks, special, off] = await Promise.all([
        supabase
          .from("staff_branch_schedules")
          .select("id, weekday, starts_at, ends_at")
          .eq("staff_id", staffId)
          .eq("branch_id", branchId)
          .order("starts_at"),
        supabase
          .from("staff_breaks")
          .select("id, weekday, starts_at, ends_at")
          .eq("staff_id", staffId)
          .order("starts_at"),
        supabase
          .from("staff_branch_day_hours")
          .select("id, day, starts_at, ends_at")
          .eq("staff_id", staffId)
          .eq("branch_id", branchId)
          .gte("day", today)
          .order("day"),
        supabase
          .from("staff_time_off")
          .select("id, day")
          .eq("staff_id", staffId)
          .gte("day", today)
          .order("day"),
      ]);
      for (const r of [shifts, breaks, special, off]) if (r.error) throw r.error;
      return {
        branchId,
        shifts: shifts.data ?? [],
        breaks: breaks.data ?? [],
        special: special.data ?? [],
        off: off.data ?? [],
      };
    },
  });

  // What a change touches elsewhere: free times, the set-up steps, the calendar.
  async function save(change: () => Promise<{ error: unknown }[]>) {
    setBusy(true);
    try {
      for (const r of await change()) if (r.error) throw r.error;
      toast.success(t("saved"), { id: "hours" });
    } catch {
      toast.error(t("error"), { id: "hours" });
    } finally {
      await queryClient.invalidateQueries({ queryKey: ["staff-week", staffId] });
      for (const key of [
        "slots",
        "availability-summary",
        "admin-staff-schedules",
        "admin-staff-day-rules",
      ])
        void queryClient.invalidateQueries({ queryKey: [key] });
      setBusy(false);
    }
  }

  const data = query.data;
  const byDay = useMemo(
    () => WEEK.map((w) => (data?.shifts ?? []).filter((s) => s.weekday === w)),
    [data],
  );

  if (query.isError) return <p className="py-8 text-center text-lg">{t("load_error")}</p>;
  if (!data) return <ListSkeleton />;

  const newShift = (weekday: number, hours: { starts_at: string; ends_at: string }) => ({
    staff_id: staffId,
    branch_id: data.branchId,
    weekday,
    starts_at: hours.starts_at,
    ends_at: hours.ends_at,
  });

  function setHours(id: string, weekday: number, starts_at: string, ends_at: string) {
    if (starts_at >= ends_at) return setProblem({ weekday, key: "order_error" });
    setProblem(null);
    void save(async () => [
      await supabase.from("staff_branch_schedules").update({ starts_at, ends_at }).eq("id", id),
    ]);
  }

  function setBreak(weekday: number, id: string | null, starts_at: string, ends_at: string) {
    if (starts_at >= ends_at) return setProblem({ weekday, key: "order_error" });
    const inside = byDay[weekday].some(
      (s) => hm(s.starts_at) <= starts_at && hm(s.ends_at) >= ends_at,
    );
    if (!inside) return setProblem({ weekday, key: "break_outside" });
    setProblem(null);
    void save(async () => [
      id
        ? await supabase.from("staff_breaks").update({ starts_at, ends_at }).eq("id", id)
        : await supabase.from("staff_breaks").insert({
            staff_id: staffId,
            branch_id: data!.branchId,
            weekday,
            starts_at,
            ends_at,
            label: "Break",
          }),
    ]);
  }

  /** The middle hour of the day, so the first tap always gives a valid break. */
  function addBreak(weekday: number) {
    const shift = byDay[weekday][0];
    const from = HALF_HOURS.indexOf(hm(shift.starts_at));
    const to = HALF_HOURS.indexOf(hm(shift.ends_at));
    const lunch = HALF_HOURS.indexOf("13:00");
    const start =
      from >= 0 && to >= 0 && (from > lunch || to < lunch + 2)
        ? Math.floor((from + to) / 2)
        : lunch;
    setBreak(weekday, null, HALF_HOURS[start], HALF_HOURS[start + 2] ?? "23:30");
  }

  const openDays = WEEK.filter((w) => byDay[w].length);
  const model = openDays.length ? byDay[openDays[0]][0] : null;

  return (
    <>
      <HourIdeas
        disabled={busy}
        value={
          model &&
          openDays.every(
            (w) =>
              hm(byDay[w][0].starts_at) === hm(model.starts_at) &&
              hm(byDay[w][0].ends_at) === hm(model.ends_at),
          )
            ? { from: hm(model.starts_at), to: hm(model.ends_at) }
            : null
        }
        onPick={(starts_at, ends_at) =>
          void save(async () => [
            openDays.length
              ? await supabase
                  .from("staff_branch_schedules")
                  .update({ starts_at, ends_at })
                  .in(
                    "id",
                    openDays.map((w) => byDay[w][0].id),
                  )
              : await supabase
                  .from("staff_branch_schedules")
                  .insert(
                    WEEK.filter((w) => w !== FRIDAY).map((w) =>
                      newShift(w, { starts_at, ends_at }),
                    ),
                  ),
          ])
        }
      />

      <ul className="divide-y rounded-3xl border bg-card">
        {WEEK.map((w) => {
          const shifts = byDay[w];
          const on = shifts.length > 0;
          const name = show.weekday(weekdayDate(w));
          return (
            <li key={w} className="px-4 py-2">
              <div className="flex min-h-14 items-center gap-3">
                <button
                  type="button"
                  disabled={!on}
                  aria-expanded={on ? opened === w : undefined}
                  onClick={() => setOpened(opened === w ? null : w)}
                  className="flex min-h-13 min-w-0 flex-1 items-center gap-2 text-start"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-semibold first-letter:uppercase">
                      {name}
                    </span>
                    {on ? (
                      <bdi dir="ltr" className="tabular-nums">
                        {shifts.map((s) => `${hm(s.starts_at)} – ${hm(s.ends_at)}`).join(", ")}
                      </bdi>
                    ) : (
                      <span className="text-muted-foreground">{t("closed")}</span>
                    )}
                  </span>
                  {on && (
                    <ChevronDown
                      aria-hidden
                      className={cn("size-5 shrink-0", opened === w && "rotate-180")}
                    />
                  )}
                </button>
                <Switch
                  checked={on}
                  disabled={busy}
                  aria-label={name}
                  onCheckedChange={(next) => {
                    setProblem(null);
                    void save(async () => [
                      next
                        ? await supabase
                            .from("staff_branch_schedules")
                            .insert(newShift(w, model ?? OPENING))
                        : await supabase
                            .from("staff_branch_schedules")
                            .delete()
                            .in(
                              "id",
                              shifts.map((s) => s.id),
                            ),
                    ]);
                  }}
                />
              </div>

              {opened === w &&
                shifts.map((s) => (
                  <div key={s.id} className="mt-3 flex gap-3">
                    <TimeSelect
                      label={t("from")}
                      value={hm(s.starts_at)}
                      disabled={busy}
                      onChange={(v) => setHours(s.id, w, v, hm(s.ends_at))}
                    />
                    <TimeSelect
                      label={t("to")}
                      value={hm(s.ends_at)}
                      disabled={busy}
                      onChange={(v) => setHours(s.id, w, hm(s.starts_at), v)}
                    />
                  </div>
                ))}

              {on &&
                opened === w &&
                data.breaks
                  .filter((b) => b.weekday === w)
                  .map((b) => (
                    <div key={b.id} className="mt-3 rounded-2xl bg-muted p-3">
                      <div className="mb-1 flex items-center justify-between">
                        <span className="font-semibold">{t("break")}</span>
                        <button
                          type="button"
                          aria-label={`${t("remove")} · ${t("break")}`}
                          disabled={busy}
                          onClick={() =>
                            void save(async () => [
                              await supabase.from("staff_breaks").delete().eq("id", b.id),
                            ])
                          }
                          className="press grid size-11 place-items-center rounded-full"
                        >
                          <X className="size-5" />
                        </button>
                      </div>
                      <div className="flex gap-3">
                        <TimeSelect
                          label={t("from")}
                          value={hm(b.starts_at)}
                          disabled={busy}
                          onChange={(v) => setBreak(w, b.id, v, hm(b.ends_at))}
                        />
                        <TimeSelect
                          label={t("to")}
                          value={hm(b.ends_at)}
                          disabled={busy}
                          onChange={(v) => setBreak(w, b.id, hm(b.starts_at), v)}
                        />
                      </div>
                    </div>
                  ))}

              <p role="alert" className="mt-2 font-semibold text-destructive empty:hidden">
                {problem?.weekday === w && t(problem.key)}
              </p>

              {on && opened === w && !data.breaks.some((b) => b.weekday === w) && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => addBreak(w)}
                  className="mb-2 mt-2 inline-flex min-h-11 items-center gap-2 font-semibold"
                >
                  <Plus className="size-5" /> {t("add_break")}
                </button>
              )}
            </li>
          );
        })}
      </ul>

      {model && openDays.length > 1 && (
        <Button
          variant="outline"
          size="lg"
          className="h-auto w-full whitespace-normal py-3"
          disabled={busy}
          onClick={() =>
            void save(async () => [
              await supabase
                .from("staff_branch_schedules")
                .update({ starts_at: model.starts_at, ends_at: model.ends_at })
                .in(
                  "id",
                  openDays.map((w) => byDay[w][0].id),
                ),
            ])
          }
        >
          <Copy /> {t("same_hours")} · {hm(model.starts_at)} – {hm(model.ends_at)}
        </Button>
      )}

      <section className="rounded-3xl border bg-card p-4">
        <h2 className="text-h3">{t("days_off")}</h2>
        <ul className="mt-2 divide-y">
          {[
            ...data.off.map((r) => ({ ...r, table: "staff_time_off" as const, hours: null })),
            ...data.special.map((r) => ({
              id: r.id,
              day: r.day,
              table: "staff_branch_day_hours" as const,
              hours: `${hm(r.starts_at)} – ${hm(r.ends_at)}`,
            })),
          ]
            .sort((a, b) => a.day.localeCompare(b.day))
            .map((r) => (
              <li key={r.id} className="flex min-h-14 items-center gap-3">
                <span className="flex-1">
                  <span className="font-semibold">{show.day(dayFromKey(r.day))}</span>
                  <br />
                  {r.hours ? <bdi dir="ltr">{r.hours}</bdi> : t("closed_all_day")}
                </span>
                <button
                  type="button"
                  aria-label={`${t("remove")} · ${show.day(dayFromKey(r.day))}`}
                  disabled={busy}
                  onClick={() =>
                    void save(async () => [await supabase.from(r.table).delete().eq("id", r.id)])
                  }
                  className="press grid size-11 place-items-center rounded-full"
                >
                  <X className="size-5" />
                </button>
              </li>
            ))}
        </ul>
        <DifferentDay
          busy={busy}
          onSave={(day, hours) =>
            save(async () => {
              // One rule per date: the new one replaces whatever was there.
              const cleared = await Promise.all([
                supabase.from("staff_time_off").delete().eq("staff_id", staffId).eq("day", day),
                supabase
                  .from("staff_branch_day_hours")
                  .delete()
                  .eq("staff_id", staffId)
                  .eq("branch_id", data.branchId)
                  .eq("day", day),
              ]);
              if (cleared.some((r) => r.error)) return cleared;
              return [
                hours
                  ? await supabase
                      .from("staff_branch_day_hours")
                      .insert({ staff_id: staffId, branch_id: data.branchId, day, ...hours })
                  : await supabase
                      .from("staff_time_off")
                      .insert({ staff_id: staffId, day, reason: "" }),
              ];
            })
          }
        />
      </section>
    </>
  );
}

/** A holiday, or a single date with its own hours. */
function DifferentDay({
  busy,
  onSave,
}: {
  busy: boolean;
  onSave: (day: string, hours: typeof OPENING | null) => Promise<void>;
}) {
  const { t } = useTranslation("desk");
  const [day, setDay] = useState("");
  const [hours, setHours] = useState<typeof OPENING | null>(null);
  const [wrong, setWrong] = useState(false);
  useEffect(() => setWrong(false), [hours]);

  return (
    <div className="mt-3 space-y-3">
      <label className="block font-semibold">
        {t("special_day")}
        <input
          type="date"
          min={dayKey(new Date())}
          value={day}
          onChange={(e) => setDay(e.target.value)}
          className="field mt-1 h-14 text-lg"
        />
      </label>
      {day && (
        <>
          <div className="grid grid-cols-2 gap-2">
            {[null, hours ?? OPENING].map((option) => (
              <button
                key={option ? "hours" : "closed"}
                type="button"
                aria-pressed={Boolean(option) === Boolean(hours)}
                onClick={() => setHours(option)}
                className={cn(
                  "press min-h-13 rounded-2xl border px-3 font-semibold",
                  Boolean(option) === Boolean(hours) &&
                    "border-primary bg-primary text-primary-foreground",
                )}
              >
                {t(option ? "other_hours" : "closed_all_day")}
              </button>
            ))}
          </div>
          {hours && (
            <div className="flex gap-3">
              <TimeSelect
                label={t("from")}
                value={hours.starts_at}
                onChange={(v) => setHours({ ...hours, starts_at: v })}
              />
              <TimeSelect
                label={t("to")}
                value={hours.ends_at}
                onChange={(v) => setHours({ ...hours, ends_at: v })}
              />
            </div>
          )}
          {wrong && (
            <p role="alert" className="font-semibold text-destructive">
              {t("order_error")}
            </p>
          )}
          <Button
            variant="lime"
            size="lg"
            className="w-full"
            disabled={busy}
            onClick={() => {
              if (hours && hours.starts_at >= hours.ends_at) return setWrong(true);
              void onSave(day, hours).then(() => {
                setDay("");
                setHours(null);
              });
            }}
          >
            {t("save")}
          </Button>
        </>
      )}
    </div>
  );
}
