import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { endOfMonth, startOfMonth, subMonths } from "date-fns";
import { toast } from "sonner";

import { Check, ChevronRight, HandCoins, Loader } from "@/components/icons";
import { Avatar } from "@/components/shared/tiles";
import { Button } from "@/components/ui/button";
import { FullPage } from "@/components/ui/full-page";
import { ListState, Tabs } from "@/features/desk/components/form-parts";
import { dayKey, useDeskDate } from "@/features/desk/desk-date";
import { useManagedBookings } from "@/features/desk/queries/bookings";
import { money, useActiveCurrency } from "@/features/desk/queries/businesses";
import { useManagedStaff } from "@/features/desk/queries/staff";
import {
  createStaffPayout,
  listStaffOwedAmounts,
  settleStaffPayout,
} from "@/features/payments/api/payout.functions";
import { listTeamPay, type PayAmount } from "@/features/payments/api/salon-money.functions";
import { PayForm, type PayRule } from "@/features/payments/components/team-pay";
import { supabase } from "@/integrations/supabase/client";
import { confirmed } from "@/lib/ask";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

type Month = "this" | "last";

function useSayAmount() {
  const { t } = useTranslation("desk");
  return (amount: NonNullable<PayAmount>) =>
    amount.kind === "percent" ? `${amount.value} %` : `${amount.value} ${t("pay_dinars")}`;
}

/** Everything about paying the team: what is owed, who made what, each one's deal and history. */
export function TeamMoney({ businessId }: { businessId: string }) {
  const { t } = useTranslation("desk");
  const currency = useActiveCurrency();
  const say = useSayAmount();
  const ids = useMemo(() => [businessId], [businessId]);
  const [month, setMonth] = useState<Month>("this");
  const [openId, setOpenId] = useState<string | null>(null);
  const range = useMemo(() => {
    const day = month === "this" ? new Date() : subMonths(new Date(), 1);
    return { from: startOfMonth(day).toISOString(), to: endOfMonth(day).toISOString() };
  }, [month]);

  const rules = useQuery({
    queryKey: ["team-pay", businessId],
    queryFn: () => listTeamPay({ data: { businessId } }),
    retry: false,
  });
  const owed = useQuery({
    queryKey: ["staff-owed", businessId],
    queryFn: () => listStaffOwedAmounts({ data: { businessId } }),
    retry: false,
  });
  const given = useQuery({
    queryKey: ["staff-given", businessId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("staff_payouts")
        .select("id, staff_id, amount, currency, paid_at")
        .eq("business_id", businessId)
        .eq("status", "paid")
        .order("paid_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
  const earned = useQuery({
    queryKey: ["staff-earned", businessId, range.from],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ledger_transactions")
        .select("account_ref, amount")
        .eq("business_id", businessId)
        .eq("account_type", "staff_payable")
        .eq("direction", "credit")
        .eq("type", "staff_earning")
        .gte("created_at", range.from)
        .lte("created_at", range.to);
      if (error) throw error;
      return data;
    },
  });
  const bookings = useManagedBookings(ids, range.from, range.to);
  const photos = useManagedStaff(ids).data;

  const parts = [rules, owed, given, earned, bookings];
  if (parts.some((q) => q.isLoading || q.isError) || !rules.data)
    return (
      <ListState
        query={{
          isLoading: parts.some((q) => q.isLoading),
          isError: true,
          refetch: () => parts.forEach((q) => q.isError && void q.refetch()),
        }}
        empty=""
      />
    );

  const now = Date.now();
  const people = rules.data.map((rule) => {
    const done = (bookings.data ?? []).filter(
      (b) =>
        b.staff_id === rule.staffId &&
        ["confirmed", "completed"].includes(b.status) &&
        (+new Date(b.starts_at) <= now || b.payment_status === "paid"),
    );
    const history = (given.data ?? []).filter((one) => one.staff_id === rule.staffId);
    return {
      ...rule,
      photo: photos?.find((p) => p.id === rule.staffId)?.avatar_url ?? null,
      visits: done.length,
      made: done.reduce((sum, b) => sum + Number(b.total_price), 0),
      earned: (earned.data ?? [])
        .filter((row) => row.account_ref === rule.staffId)
        .reduce((sum, row) => sum + Number(row.amount), 0),
      owed: owed.data?.find((row) => row.staffId === rule.staffId) ?? null,
      history,
    };
  });
  const toGive = people.reduce((sum, p) => sum + (p.owed?.pay ?? 0), 0);
  const givenNow = (given.data ?? [])
    .filter((one) => one.paid_at && one.paid_at >= startOfMonth(new Date()).toISOString())
    .reduce((sum, one) => sum + Number(one.amount), 0);
  const open = people.find((p) => p.staffId === openId) ?? null;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <section className="rounded-3xl bg-primary p-5 text-primary-foreground">
        <p className="text-lg">{t(toGive > 0 ? "tm_to_give" : "tm_all_given")}</p>
        <p className="text-stat">{money(toGive, currency)}</p>
        <p className="mt-4 flex justify-between gap-3 rounded-2xl bg-white/12 p-3 text-lg">
          {t("tm_given_month")}
          <span className="font-semibold">{money(givenNow, currency)}</span>
        </p>
      </section>

      <Tabs
        value={month}
        onChange={setMonth}
        options={[
          { value: "this", label: t("money_month") },
          { value: "last", label: t("money_last_month") },
        ]}
      />

      <ul className="space-y-3">
        {people.map((p) => (
          <li key={p.staffId}>
            <button
              type="button"
              onClick={() => setOpenId(p.staffId)}
              className="press w-full rounded-3xl border bg-card p-4 text-start"
            >
              <span className="flex items-center gap-3">
                <Avatar name={p.name} photo={p.photo} className="size-14 shrink-0 text-xl" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-h3">{p.name}</span>
                  <span className={cn("block", !p.share && "font-semibold text-wait-foreground")}>
                    {p.share ? t("tm_each", { v1: say(p.share) }) : t("tm_set")}
                  </span>
                </span>
                <ChevronRight aria-hidden className="size-6 shrink-0 rtl:rotate-180" />
              </span>
              <span className="mt-4 grid grid-cols-3 gap-2">
                <Part label={t("tm_made")} value={money(p.made, currency)} />
                <Part label={t("tm_earned")} value={money(p.earned, currency)} />
                <Part
                  label={t("tm_left")}
                  value={money(p.owed?.pay ?? 0, currency)}
                  wait={Boolean(p.owed?.pay)}
                />
              </span>
            </button>
          </li>
        ))}
      </ul>

      <FullPage
        open={Boolean(open)}
        onOpenChange={(next) => !next && setOpenId(null)}
        title={open?.name ?? ""}
      >
        {open && <PersonMoney businessId={businessId} person={open} currency={currency} />}
      </FullPage>
    </div>
  );
}

function Part({ label, value, wait }: { label: string; value: string; wait?: boolean }) {
  return (
    <span
      className={cn(
        "flex min-w-0 flex-col justify-between gap-1 rounded-2xl bg-secondary p-3",
        wait && "bg-wait text-wait-foreground",
      )}
    >
      <span className="text-sm leading-tight">{label}</span>
      <span className="font-semibold">{value}</span>
    </span>
  );
}

type PersonProps = PayRule & {
  owed: { owed: number; deduction: number; pay: number } | null;
  history: { id: string; amount: number; currency: string; paid_at: string | null }[];
};

/** One person: what to give them now, their deal, and what they already got. */
function PersonMoney({
  businessId,
  person,
  currency,
}: {
  businessId: string;
  person: PersonProps;
  currency: string;
}) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const say = useSayAmount();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState(false);
  const { owed, history, share, deduction } = person;

  const pay = useMutation({
    mutationFn: async () => {
      const { payoutId } = await createStaffPayout({
        data: {
          businessId,
          staffId: person.staffId,
          periodStart: history[0]?.paid_at?.slice(0, 10) ?? "2015-01-01",
          periodEnd: dayKey(new Date()),
          // The same press sent twice is one payment; the next one, even today, is another.
          idempotencyKey: `${person.staffId}:${history.length}`,
        },
      });
      await settleStaffPayout({ data: { payoutId, status: "paid" } });
    },
    onSuccess: () => toast.success(t("saved")),
    onError: () => toast.error(t("error")),
    onSettled: () =>
      Promise.all(
        ["staff-owed", "staff-given"].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key, businessId] }),
        ),
      ),
  });

  async function give() {
    const sure = await confirmed({
      title: t("tm_give_q", { v1: money(owed!.pay, currency), v2: person.name }),
      text: t("tm_give_text"),
      yes: t("money_given_yes"),
      no: t("back"),
    });
    if (sure) pay.mutate();
  }

  return (
    <div className="space-y-6 pb-6">
      <section
        className={cn(
          "rounded-3xl p-5",
          owed ? "bg-wait text-wait-foreground" : "bg-primary-surface",
        )}
      >
        <p className="text-lg">{t("tm_left")}</p>
        <p className="text-stat">{money(owed?.pay ?? 0, currency)}</p>
        {owed && owed.deduction > 0 && (
          <p className="mt-2">
            {t("owed_minus", {
              v1: money(owed.owed, currency),
              v2: money(owed.deduction, currency),
            })}
          </p>
        )}
        {owed && (
          <Button
            variant="lime"
            size="lg"
            className="mt-4 w-full text-lg"
            disabled={pay.isPending}
            onClick={() => void give()}
          >
            {pay.isPending ? <Loader className="animate-spin" /> : <HandCoins />}
            {t("money_given")}
          </Button>
        )}
      </section>

      <section className="rounded-3xl border bg-card p-5">
        <h2 className="text-h3">{t("tm_rule")}</h2>
        <p className="mt-2 text-lg">{share ? t("tm_each", { v1: say(share) }) : t("tm_no_rule")}</p>
        {deduction && <p className="mt-1 text-lg">{t("tm_minus", { v1: say(deduction) })}</p>}
        <Button
          variant={share || owed ? "outline" : "lime"}
          size="lg"
          className="mt-4 w-full"
          onClick={() => setEditing(true)}
        >
          {t(share ? "tm_change" : "tm_set")}
        </Button>
      </section>

      <section>
        <h2 className="mb-3 text-h3">{t("tm_history")}</h2>
        {history.length ? (
          <ul className="divide-y rounded-3xl border bg-card">
            {history.map((one) => (
              <li key={one.id} className="flex min-h-16 items-center gap-3 px-4 text-lg">
                <Check aria-hidden className="size-5 shrink-0 text-primary" weight="bold" />
                <span className="min-w-0 flex-1">{one.paid_at && show.day(one.paid_at)}</span>
                <span className="font-semibold">{money(Number(one.amount), one.currency)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-lg text-muted-foreground">{t("tm_no_history")}</p>
        )}
      </section>

      <FullPage open={editing} onOpenChange={setEditing} title={t("tm_rule")}>
        <PayForm businessId={businessId} person={person} onDone={() => setEditing(false)} />
      </FullPage>
    </div>
  );
}
