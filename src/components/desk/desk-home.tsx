import { useMemo } from "react";
import { Link } from "@tanstack/react-router";
import { addDays, endOfWeek, isSameDay, startOfDay, startOfWeek } from "date-fns";
import { Plus } from "lucide-react";

import { EmptyState } from "@/components/dallty/empty-state";
import { SetupChecklist } from "@/components/desk/setup-checklist";
import { AppointmentList, RequestCard } from "@/components/desk/appointment-row";
import { useDeskActions } from "@/components/desk/desk-provider";
import { DeskHeader, ListLoading, LoadFailed } from "@/components/desk/desk-ui";
import { Button } from "@/components/ui/button";
import { useDateFormat } from "@/hooks/use-date-format";
import { useAgenda, useDesk } from "@/lib/desk";
import { useTranslation } from "@/lib/i18n/hooks";

/** The first page of the day, for owners and specialists alike: who is waiting for an
 *  answer, who comes today, who comes tomorrow. */
export function DeskHome() {
  const { t } = useTranslation("desk");
  const fd = useDateFormat();
  const desk = useDesk();
  const { add } = useDeskActions();

  const range = useMemo(() => {
    const today = startOfDay(new Date());
    // The salon week runs Saturday to Friday.
    const week = { weekStartsOn: 6 } as const;
    const from = startOfWeek(today, week);
    const weekEnd = endOfWeek(today, week);
    const after = addDays(today, 2);
    return { today, weekEnd, from, to: after > weekEnd ? after : weekEnd };
  }, []);
  const agenda = useAgenda(range.from, range.to);
  const horizon = useMemo(() => addDays(range.today, 366), [range.today]);
  const requestsQuery = useAgenda(range.today, horizon, "pending");

  const now = new Date();
  const requests = (requestsQuery.data ?? []).filter((a) => new Date(a.startsAt) > now);
  const live = (agenda.data ?? []).filter(
    (a) => a.status !== "cancelled" && a.status !== "no_show" && a.status !== "pending",
  );
  const on = (day: Date) => live.filter((a) => isSameDay(new Date(a.startsAt), day));
  const today = on(range.today);
  const tomorrow = on(addDays(range.today, 1));
  const income = (list: typeof live) => list.reduce((sum, a) => sum + a.totalPrice, 0);
  const week = live.filter((a) => new Date(a.startsAt) <= range.weekEnd);

  if (!desk.isLoading && !desk.business) {
    return <EmptyState prop="shop" title={t("no_salon")} subtitle={t("no_salon_help")} />;
  }

  return (
    <>
      <DeskHeader title={t("nav_today")} subtitle={fd(now, "EEEE d MMMM")} />
      {desk.isOwnerAccount && <SetupChecklist />}

      {requests.length > 0 && (
        <section className="mb-8">
          <h2 className="text-h3 mb-3 flex items-center gap-2">
            {t("waiting_answer")}
            <span className="grid min-w-7 place-items-center rounded-full bg-[#ffe08a] px-2 text-base font-semibold leading-7 text-[#3d2c00]">
              {requests.length}
            </span>
          </h2>
          <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {requests.slice(0, 6).map((a) => (
              <RequestCard key={a.id} appointment={a} />
            ))}
          </ul>
          {requests.length > 6 && (
            <Button asChild variant="outline" className="mt-3">
              <Link to="/admin/appointments" search={{ show: "pending" }}>
                {t("see_all", { n: requests.length })}
              </Link>
            </Button>
          )}
        </section>
      )}

      {agenda.isError ? (
        <LoadFailed onRetry={() => void agenda.refetch()} />
      ) : agenda.isPending ? (
        <ListLoading />
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-8">
            <section>
              <h2 className="text-h3 mb-3">{t("todays_appointments")}</h2>
              {today.length ? (
                <AppointmentList appointments={today} />
              ) : (
                <div className="rounded-3xl border bg-card px-4">
                  <EmptyState
                    prop="no-bookings"
                    title={t("nothing_today")}
                    subtitle={t("nothing_today_help")}
                    action={
                      <Button variant="lime" onClick={() => add()}>
                        <Plus />
                        {t("add_appointment")}
                      </Button>
                    }
                  />
                </div>
              )}
            </section>
            {tomorrow.length > 0 && (
              <section>
                <h2 className="text-h3 mb-3">{t("tomorrow")}</h2>
                <AppointmentList appointments={tomorrow} />
              </section>
            )}
          </div>

          {desk.canSeeIncome && (
            <section className="lg:pt-10">
              <h2 className="sr-only">{t("in_numbers")}</h2>
              <dl className="divide-y rounded-3xl border bg-card px-4">
                <Figure
                  label={t("nav_today")}
                  count={today.length}
                  amount={desk.money(income(today))}
                />
                <Figure
                  label={t("this_week")}
                  count={week.length}
                  amount={desk.money(income(week))}
                />
              </dl>
              <p className="mt-2 px-1 text-sm text-muted-foreground">{t("numbers_help")}</p>
            </section>
          )}
        </div>
      )}
    </>
  );
}

function Figure({ label, count, amount }: { label: string; count: number; amount: string }) {
  const { t } = useTranslation("desk");
  return (
    <div className="flex items-baseline justify-between gap-4 py-4">
      <dt>{label}</dt>
      <dd className="text-end">
        <span className="block text-xl font-semibold tabular-nums">{amount}</span>
        <span className="text-sm text-muted-foreground">
          {count === 1 ? t("count_one") : t("count", { n: count })}
        </span>
      </dd>
    </div>
  );
}
