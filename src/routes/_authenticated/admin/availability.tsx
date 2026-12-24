import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Check, Loader, X } from "@/components/icons";
import { toast } from "sonner";

import { ListSkeleton } from "@/components/shared/skeletons";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { dayFromKey, dayKey, useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";
import { HoursBar } from "@/features/desk/components/hours-bar";
import { Week, type Hours } from "@/features/desk/components/opening-hours-editor";
import { saveProblem } from "@/features/desk/save-problem";
import { saveWeek, toWeek, type SavedWeek } from "@/features/desk/week-hours";

export const Route = createFileRoute("/_authenticated/admin/availability")({
  validateSearch: (search: Record<string, unknown>): { staff?: string } => ({
    staff: typeof search.staff === "string" ? search.staff : undefined,
  }),
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: HoursPage,
});

const OPENING = { starts_at: "09:00", ends_at: "19:00" };
const hm = (v: string) => v.slice(0, 5);

/** One week on one page: tap the days, slide the hours. It saves by itself. */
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
      <StaffWeek key={staffId} staffId={staffId} />
    </div>
  );
}

/** What hours change elsewhere: free times, the set-up steps, the calendar. */
function refreshTimes(queryClient: QueryClient) {
  for (const key of [
    "slots",
    "availability-summary",
    "admin-staff-schedules",
    "admin-staff-day-rules",
  ])
    void queryClient.invalidateQueries({ queryKey: [key] });
}

function StaffWeek({ staffId }: { staffId: string }) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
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

  async function save(change: () => Promise<{ error: unknown }[]>) {
    setBusy(true);
    try {
      for (const r of await change()) if (r.error) throw r.error;
      toast.success(t("saved"), { id: "hours" });
    } catch {
      toast.error(t("error"), { id: "hours" });
    } finally {
      await queryClient.invalidateQueries({ queryKey: ["staff-week", staffId] });
      refreshTimes(queryClient);
      setBusy(false);
    }
  }

  const data = query.data;
  // The page shows what is being chosen at once; it is saved when the finger rests.
  const [chosen, setChosen] = useState<Hours[] | null>(null);
  const [saving, setSaving] = useState(false);
  const waiting = useRef<{ week: Hours[]; timer: ReturnType<typeof setTimeout> } | null>(null);
  const last = useRef<Promise<void>>(Promise.resolve());

  const write = useCallback(() => {
    const next = waiting.current;
    if (!next) return;
    clearTimeout(next.timer);
    waiting.current = null;
    setSaving(true);
    // One after the other, each on top of what the one before really saved.
    last.current = last.current.then(async () => {
      const key = ["staff-week", staffId, today];
      try {
        const saved = queryClient.getQueryData<SavedWeek>(key);
        if (saved) await saveWeek(staffId, saved, next.week);
        toast.success(t("saved"), { id: "hours" });
      } catch (err) {
        toast.error(t(saveProblem(err)), { id: "hours" });
      }
      await queryClient.refetchQueries({ queryKey: key });
      refreshTimes(queryClient);
      if (!waiting.current) {
        setChosen(null);
        setSaving(false);
      }
    });
  }, [queryClient, staffId, t, today]);
  // Leaving the page saves what was just chosen.
  useEffect(() => write, [write]);

  function choose(week: Hours[]) {
    if (waiting.current) clearTimeout(waiting.current.timer);
    waiting.current = { week, timer: setTimeout(write, 700) };
    setChosen(week);
  }

  if (query.isError) return <p className="py-8 text-center text-lg">{t("load_error")}</p>;
  if (!data) return <ListSkeleton />;

  return (
    <>
      <p role="status" className="flex items-center gap-2 text-muted-foreground">
        {saving || chosen ? (
          <>
            <Loader className="size-5 animate-spin" /> {t("hours_saving")}
          </>
        ) : (
          <>
            <Check className="size-5" /> {t("hours_saved")}
          </>
        )}
      </p>
      <Week week={chosen ?? toWeek(data)} onChange={choose} breaks />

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
            <HoursBar
              name={t("special_day")}
              value={{ from: hours.starts_at, to: hours.ends_at }}
              fine
              onChange={({ from, to }) => setHours({ starts_at: from, ends_at: to })}
            />
          )}
          <Button
            variant="lime"
            size="lg"
            className="w-full"
            disabled={busy}
            onClick={() => {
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
