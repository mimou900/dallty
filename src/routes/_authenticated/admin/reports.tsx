import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  endOfDay,
  endOfMonth,
  endOfWeek,
  endOfYear,
  startOfDay,
  startOfMonth,
  startOfWeek,
  startOfYear,
  subMonths,
} from "date-fns";
import { Download, Loader } from "@/components/icons";
import { toast } from "sonner";

import { ListState, More, Tabs } from "@/features/desk/components/form-parts";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { money, useActiveCurrency, useManagedBusinesses } from "@/features/desk/queries/businesses";
import { useManagedStaff } from "@/features/desk/queries/staff";
import { useManagedServices } from "@/features/desk/queries/services";
import { useManagedBookings } from "@/features/desk/queries/bookings";
import { dayFromKey, dayKey } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import {
  createStaffPayout,
  listStaffOwedAmounts,
  settleStaffPayout,
} from "@/features/payments/api/payout.functions";
import { exportReportExcel } from "@/features/desk/report-export";

export const Route = createFileRoute("/_authenticated/admin/reports")({
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: MoneyPage,
});

const PERIODS = ["today", "week", "month", "last_month", "year", "dates"] as const;
type Period = (typeof PERIODS)[number];
const PERIOD_KEY = {
  today: "today",
  week: "money_week",
  month: "money_month",
  last_month: "money_last_month",
  year: "money_year",
  dates: "money_dates",
} as const;

/** How much the salon made: one big number, then what it is made of. */
function MoneyPage() {
  const { t } = useTranslation("desk");
  const currency = useActiveCurrency();
  const businesses = useManagedBusinesses();
  const ids = useMemo(() => (businesses.data ?? []).map((b) => b.id), [businesses.data]);
  const [period, setPeriod] = useState<Period>("month");
  const [from, setFrom] = useState(() => dayKey(startOfMonth(new Date())));
  const [to, setTo] = useState(() => dayKey(new Date()));

  const range = useMemo(() => {
    const now = new Date();
    const last = subMonths(now, 1);
    const [a, b] = {
      today: [startOfDay(now), endOfDay(now)],
      week: [startOfWeek(now), endOfWeek(now)],
      month: [startOfMonth(now), endOfMonth(now)],
      last_month: [startOfMonth(last), endOfMonth(last)],
      year: [startOfYear(now), endOfYear(now)],
      dates: [dayFromKey(from), endOfDay(dayFromKey(to))],
    }[period];
    return { from: a.toISOString(), to: b.toISOString() };
  }, [period, from, to]);

  const bookings = useManagedBookings(ids, range.from, range.to);
  const services = useManagedServices(ids).data;
  const team = useManagedStaff(ids).data;
  const ledger = useQuery({
    queryKey: ["admin-ledger", ids, range.from, range.to],
    enabled: ids.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ledger_transactions")
        .select("type, direction, amount, account_type")
        .in("business_id", ids)
        .gte("created_at", range.from)
        .lte("created_at", range.to);
      if (error) throw error;
      return data;
    },
  });

  const stats = useMemo(() => {
    const rows = bookings.data ?? [];
    const now = Date.now();
    const kept = rows.filter((b) => ["confirmed", "completed"].includes(b.status));
    const sum = (list: typeof rows) => list.reduce((s, b) => s + Number(b.total_price), 0);
    // Money counts once the client was there; what is ahead is shown apart.
    const made = kept.filter((b) => +new Date(b.starts_at) <= now || b.payment_status === "paid");
    const group = (key: "service_id" | "staff_id", name: (id: string) => string | undefined) => {
      const map = new Map<string, { count: number; total: number }>();
      for (const b of made) {
        const g = map.get(b[key]) ?? { count: 0, total: 0 };
        map.set(b[key], { count: g.count + 1, total: g.total + Number(b.total_price) });
      }
      return [...map]
        .map(([id, g]) => ({ id, name: name(id) ?? "", ...g }))
        .sort((a, b) => b.total - a.total);
    };
    const paid = sum(made.filter((b) => b.payment_status === "paid"));
    return {
      total: sum(made),
      paid,
      due: sum(made) - paid,
      ahead: sum(kept) - sum(made),
      clients: made.length,
      missed: rows.filter((b) => b.status === "no_show").length,
      cancelled: rows.filter((b) => b.status === "cancelled").length,
      services: group("service_id", (id) => services?.find((s) => s.id === id)?.name),
      team: group("staff_id", (id) => team?.find((s) => s.id === id)?.full_name),
    };
  }, [bookings.data, services, team]);

  const parts = useMemo(() => {
    const total = (type: string, direction: string, account?: string) =>
      (ledger.data ?? [])
        .filter(
          (r) =>
            r.type === type &&
            r.direction === direction &&
            (!account || r.account_type === account),
        )
        .reduce((s, r) => s + Number(r.amount), 0);
    return {
      tips: total("tip", "credit"),
      refunds: total("refund", "debit"),
      commission: total("commission", "debit", "business_balance"),
      team: total("staff_earning", "credit", "staff_payable"),
    };
  }, [ledger.data]);

  async function download() {
    try {
      await exportReportExcel({
        fileName: `dallty-${range.from.slice(0, 10)}-${range.to.slice(0, 10)}`,
        title: t("money_total"),
        tables: [
          {
            title: t("money_total"),
            headers: ["", ""],
            rows: [
              [t("money_total"), stats.total],
              [t("pay_paid"), stats.paid],
              [t("pay_due"), stats.due],
              [t("money_clients"), stats.clients],
              [t("money_missed"), stats.missed],
              [t("money_cancelled"), stats.cancelled],
              [t("pay_tip"), parts.tips],
              [t("money_refunds"), parts.refunds],
              [t("money_commission"), parts.commission],
            ],
          },
          {
            title: t("nav_services"),
            headers: [t("svc_name"), t("money_clients"), t("money_total")],
            rows: stats.services.map((s) => [s.name, s.count, s.total]),
          },
          {
            title: t("nav_team"),
            headers: [t("team_name"), t("money_clients"), t("money_total")],
            rows: stats.team.map((s) => [s.name, s.count, s.total]),
          },
        ],
      });
    } catch {
      toast.error(t("load_error"));
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Tabs
        value={period}
        onChange={setPeriod}
        options={PERIODS.map((p) => ({ value: p, label: t(PERIOD_KEY[p]) }))}
      />
      {period === "dates" && (
        <div className="grid grid-cols-2 gap-3">
          {(
            [
              ["from", from, setFrom],
              ["to", to, setTo],
            ] as const
          ).map(([key, value, change]) => (
            <label key={key} className="min-w-0 text-lg font-semibold">
              {t(key)}
              <input
                type="date"
                value={value}
                min={key === "to" ? from : undefined}
                max={key === "from" ? to : undefined}
                onChange={(e) => e.target.value && change(e.target.value)}
                className="field mt-2 h-14 min-w-0"
              />
            </label>
          ))}
        </div>
      )}

      {businesses.isLoading || bookings.isLoading || bookings.isError || businesses.isError ? (
        <ListState
          query={{
            isLoading: businesses.isLoading || bookings.isLoading,
            isError: true,
            refetch: () => (businesses.isError ? businesses.refetch() : bookings.refetch()),
          }}
          empty=""
        />
      ) : (
        <>
          <section className="rounded-3xl bg-primary p-5 text-primary-foreground">
            <p className="text-lg">{t("money_total")}</p>
            <p className="text-4xl font-semibold">{money(stats.total, currency)}</p>
            <div className="mt-4 grid grid-cols-2 gap-3">
              <Figure label={t("pay_paid")} value={money(stats.paid, currency)} />
              <Figure label={t("pay_due")} value={money(stats.due, currency)} />
            </div>
          </section>
          <section className="grid grid-cols-3 gap-2 text-center">
            <Count label={t("money_clients")} value={stats.clients} />
            <Count label={t("money_missed")} value={stats.missed} />
            <Count label={t("money_cancelled")} value={stats.cancelled} />
          </section>
          {stats.ahead > 0 && (
            <p className="flex justify-between gap-3 rounded-2xl bg-secondary p-4 text-lg">
              {t("money_ahead")}
              <span className="font-semibold">{money(stats.ahead, currency)}</span>
            </p>
          )}
          <Ranking title={t("nav_services")} rows={stats.services} currency={currency} />
          {(team?.length ?? 0) > 1 && (
            <Ranking title={t("nav_team")} rows={stats.team} currency={currency} />
          )}
          {ids[0] && <TeamPay businessId={ids[0]} />}
          <More>
            <dl className="space-y-3 text-lg">
              {(
                [
                  ["pay_tip", parts.tips],
                  ["money_team_share", parts.team],
                  ["money_commission", parts.commission],
                  ["money_refunds", parts.refunds],
                ] as const
              ).map(([key, value]) => (
                <div key={key} className="flex justify-between gap-3">
                  <dt>{t(key)}</dt>
                  <dd className="font-semibold">{ledger.isError ? "—" : money(value, currency)}</dd>
                </div>
              ))}
            </dl>
            <Button variant="outline" size="lg" className="w-full" onClick={() => void download()}>
              <Download /> {t("money_download")}
            </Button>
          </More>
        </>
      )}
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl bg-white/12 p-3">
      <p>{label}</p>
      <p className="text-xl font-semibold">{value}</p>
    </div>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border bg-card p-3">
      <p className="text-2xl font-semibold">{value}</p>
      <p>{label}</p>
    </div>
  );
}

function Ranking({
  title,
  rows,
  currency,
}: {
  title: string;
  rows: { id: string; name: string; count: number; total: number }[];
  currency: string;
}) {
  if (!rows.length) return null;
  return (
    <section>
      <h2 className="mb-3 text-h3">{title}</h2>
      <ul className="space-y-3">
        {rows.slice(0, 5).map((r) => (
          <li key={r.id}>
            <div className="flex justify-between gap-3 text-lg">
              <span className="min-w-0 truncate">
                {r.name} <span className="text-muted-foreground">× {r.count}</span>
              </span>
              <span className="shrink-0 font-semibold">{money(r.total, currency)}</span>
            </div>
            <div aria-hidden className="mt-1 h-3 rounded-full bg-secondary">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${Math.max(3, (r.total / (rows[0].total || 1)) * 100)}%` }}
              />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** What the salon still has to give to each person. */
function TeamPay({ businessId }: { businessId: string }) {
  const { t } = useTranslation("desk");
  const currency = useActiveCurrency();
  const queryClient = useQueryClient();
  const [asking, setAsking] = useState<string | null>(null);
  const owed = useQuery({
    queryKey: ["staff-owed", businessId],
    queryFn: () => listStaffOwedAmounts({ data: { businessId } }),
    retry: false,
  });
  const pay = useMutation({
    mutationFn: async (staffId: string) => {
      const created = await createStaffPayout({
        data: { businessId, staffId, periodStart: "2015-01-01", periodEnd: dayKey(new Date()) },
      });
      await settleStaffPayout({ data: { payoutId: created.payoutId, status: "paid" } });
    },
    onSuccess: () => toast.success(t("saved")),
    onError: () => toast.error(t("error")),
    onSettled: () => {
      setAsking(null);
      void queryClient.invalidateQueries({ queryKey: ["staff-owed", businessId] });
    },
  });
  const rows = (owed.data ?? []).filter((r) => r.owed > 0);
  if (!rows.length) return null;

  return (
    <section>
      <h2 className="mb-3 text-h3">{t("money_owed")}</h2>
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.staffId} className="rounded-3xl border bg-card p-4">
            <p className="flex justify-between gap-3 text-lg font-semibold">
              {r.fullName}
              <span className="shrink-0">{money(r.owed, currency)}</span>
            </p>
            {asking === r.staffId ? (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button variant="outline" size="lg" onClick={() => setAsking(null)}>
                  {t("back")}
                </Button>
                <Button
                  variant="default"
                  size="lg"
                  disabled={pay.isPending}
                  onClick={() => pay.mutate(r.staffId)}
                >
                  {pay.isPending && <Loader className="animate-spin" />}
                  {t("money_given_yes")}
                </Button>
              </div>
            ) : (
              <Button
                variant="outline"
                size="lg"
                className="mt-3 w-full"
                onClick={() => setAsking(r.staffId)}
              >
                {t("money_given")}
              </Button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
