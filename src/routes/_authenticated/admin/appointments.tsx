import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { addDays, isSameDay, startOfDay } from "date-fns";
import { Search } from "lucide-react";

import { EmptyState } from "@/components/dallty/empty-state";
import { AppointmentList } from "@/components/desk/appointment-row";
import { Choices, DeskHeader, ListLoading, LoadFailed } from "@/components/desk/desk-ui";
import { useDateFormat } from "@/hooks/use-date-format";
import { useAgenda, type Appointment } from "@/lib/desk";
import { useTranslation } from "@/lib/i18n/hooks";

const SHOW = ["upcoming", "pending", "past", "cancelled"] as const;
type Show = (typeof SHOW)[number];

export const Route = createFileRoute("/_authenticated/admin/appointments")({
  validateSearch: (search: Record<string, unknown>): { show?: Show } => ({
    show: SHOW.find((s) => s === search.show),
  }),
  head: () => ({ meta: [{ title: "Appointments — Dallty" }] }),
  component: AppointmentsPage,
});

function AppointmentsPage() {
  const { t } = useTranslation("desk");
  const fd = useDateFormat();
  const show = Route.useSearch().show ?? "upcoming";
  const navigate = Route.useNavigate();
  const [term, setTerm] = useState("");
  const range = useMemo(() => {
    const today = startOfDay(new Date());
    return { from: addDays(today, -180), today, to: addDays(today, 366) };
  }, []);
  // Past ones only load when asked for.
  const back = show === "past" || show === "cancelled";
  const query = useAgenda(
    back ? range.from : range.today,
    show === "past" ? addDays(range.today, 1) : range.to,
    show === "pending" ? "pending" : undefined,
  );

  const days = useMemo(() => {
    const now = new Date();
    const q = term.trim().toLowerCase();
    const digits = q.replace(/\D/g, "").replace(/^0/, "");
    const off = (a: Appointment) => a.status === "cancelled" || a.status === "no_show";
    const list = (query.data ?? []).filter((a) => {
      const ended = new Date(a.endsAt) < now;
      if (show === "cancelled" ? !off(a) : off(a)) return false;
      if (show === "past" ? !ended : show !== "cancelled" && ended) return false;
      if (!q) return true;
      return (
        [a.customerName, a.serviceName, a.serviceNameAr, a.staffName, a.reference].some((v) =>
          v?.toLowerCase().includes(q),
        ) ||
        (digits.length > 2 && Boolean(a.customerPhone?.includes(digits)))
      );
    });
    if (back) list.reverse();
    const groups: { day: Date; items: Appointment[] }[] = [];
    for (const a of list) {
      const day = startOfDay(new Date(a.startsAt));
      const last = groups[groups.length - 1];
      if (last && isSameDay(last.day, day)) last.items.push(a);
      else groups.push({ day, items: [a] });
    }
    return groups;
  }, [query.data, term, show, back]);

  return (
    <>
      <DeskHeader title={t("nav_find")} />
      <div className="mb-5 space-y-3">
        <label className="field flex max-w-xl items-center gap-2">
          <Search aria-hidden className="size-5 shrink-0 text-muted-foreground" />
          <input
            type="search"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder={t("find_hint")}
            aria-label={t("find_hint")}
            className="min-w-0 flex-1 bg-transparent outline-none"
          />
        </label>
        <Choices
          label={t("nav_find")}
          value={show}
          onChange={(next) =>
            void navigate({
              search: { show: next === "upcoming" ? undefined : next },
              replace: true,
            })
          }
          options={SHOW.map((s) => ({ value: s, label: t(`show_${s}`) }))}
        />
      </div>

      {query.isError ? (
        <LoadFailed onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <ListLoading />
      ) : days.length === 0 ? (
        <EmptyState
          prop={term ? "no-results" : "no-bookings"}
          title={term ? t("nothing_found") : t("nothing_here")}
        />
      ) : (
        <div className="max-w-3xl space-y-7">
          {days.map(({ day, items }) => (
            <section key={+day}>
              <h2 className="mb-2 font-semibold first-letter:uppercase">
                {isSameDay(day, range.today)
                  ? t("nav_today")
                  : isSameDay(day, addDays(range.today, 1))
                    ? t("tomorrow")
                    : fd(day, "EEEE d MMMM")}
              </h2>
              <AppointmentList appointments={items} />
            </section>
          ))}
        </div>
      )}
    </>
  );
}
