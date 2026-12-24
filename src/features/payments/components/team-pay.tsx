import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Loader } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Choice, TextInput } from "@/features/desk/components/form-parts";
import { dayKey } from "@/features/desk/desk-date";
import { money, useActiveCurrency } from "@/features/desk/queries/businesses";
import {
  createStaffPayout,
  listStaffOwedAmounts,
  settleStaffPayout,
} from "@/features/payments/api/payout.functions";
import {
  listTeamPay,
  saveTeamPay,
  type PayAmount,
} from "@/features/payments/api/salon-money.functions";
import { useTranslation } from "@/lib/i18n/hooks";

/** What the salon still has to give to each person. */
export function TeamOwed({ businessId }: { businessId: string }) {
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
  const rows = owed.data ?? [];
  if (!rows.length) return null;

  return (
    <section>
      <h2 className="mb-3 text-h3">{t("money_owed")}</h2>
      <ul className="space-y-3">
        {rows.map((r) => (
          <li key={r.staffId} className="rounded-3xl border bg-card p-4">
            <p className="flex justify-between gap-3 text-lg font-semibold">
              {r.fullName}
              <span className="shrink-0">{money(r.pay, currency)}</span>
            </p>
            {r.deduction > 0 && (
              <p className="text-muted-foreground">
                {t("owed_minus", {
                  v1: money(r.owed, currency),
                  v2: money(r.deduction, currency),
                })}
              </p>
            )}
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

type Person = NonNullable<Awaited<ReturnType<typeof listTeamPay>>>[number];

/** What each person earns, and what the salon takes off every time it pays them. */
export function TeamPay({ businessId }: { businessId: string }) {
  const { t } = useTranslation("desk");
  const [open, setOpen] = useState<string | null>(null);
  const team = useQuery({
    queryKey: ["team-pay", businessId],
    queryFn: () => listTeamPay({ data: { businessId } }),
    retry: false,
  });
  if (!team.data?.length) return null;

  const say = (amount: PayAmount, none: string) =>
    !amount
      ? none
      : amount.kind === "percent"
        ? `${amount.value}%`
        : `${amount.value} ${t("pay_dinars")}`;

  return (
    <section>
      <h2 className="text-h3">{t("pay_team")}</h2>
      <p className="mb-3 text-muted-foreground">{t("pay_team_sub")}</p>
      <ul className="divide-y rounded-3xl border bg-card">
        {team.data.map((person) => (
          <li key={person.staffId}>
            {open === person.staffId ? (
              <PayForm businessId={businessId} person={person} onDone={() => setOpen(null)} />
            ) : (
              <button
                type="button"
                onClick={() => setOpen(person.staffId)}
                className="press flex min-h-16 w-full items-center justify-between gap-3 px-4 py-3 text-start"
              >
                <span className="min-w-0 truncate text-lg font-semibold">{person.name}</span>
                <span className="shrink-0 text-end">
                  {say(person.share, t("pay_not_set"))}
                  {person.deduction && (
                    <span dir="ltr" className="block text-sm text-muted-foreground">
                      − {say(person.deduction, "")}
                    </span>
                  )}
                </span>
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

type Draft = { kind: "none" | "percent" | "dinars"; value: string };
const draftOf = (amount: PayAmount): Draft =>
  amount ? { kind: amount.kind, value: String(amount.value) } : { kind: "none", value: "" };
const amountOf = ({ kind, value }: Draft): PayAmount =>
  kind === "none" || !Number(value) ? null : { kind, value: Number(value) };
const isDone = ({ kind, value }: Draft) =>
  kind === "none" || (Number(value) > 0 && (kind === "dinars" || Number(value) <= 100));

function PayForm({
  businessId,
  person,
  onDone,
}: {
  businessId: string;
  person: Person;
  onDone: () => void;
}) {
  const { t } = useTranslation("desk");
  const queryClient = useQueryClient();
  const [share, setShare] = useState(() => draftOf(person.share));
  const [deduction, setDeduction] = useState(() => draftOf(person.deduction));
  const save = useMutation({
    mutationFn: () =>
      saveTeamPay({
        data: {
          businessId,
          staffId: person.staffId,
          share: amountOf(share),
          deduction: amountOf(deduction),
        },
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["team-pay", businessId] }),
        queryClient.invalidateQueries({ queryKey: ["staff-owed", businessId] }),
      ]);
      toast.success(t("saved"));
      onDone();
    },
    onError: () => toast.error(t("error")),
  });

  return (
    <form
      className="space-y-5 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <p className="text-h3">{person.name}</p>
      <Amount legend={t("pay_share")} value={share} onChange={setShare} />
      <Amount legend={t("pay_minus")} value={deduction} onChange={setDeduction} />
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" size="lg" onClick={onDone}>
          {t("back")}
        </Button>
        <Button
          type="submit"
          variant="lime"
          size="lg"
          disabled={save.isPending || !isDone(share) || !isDone(deduction)}
        >
          {save.isPending && <Loader className="animate-spin" />}
          {t("save")}
        </Button>
      </div>
    </form>
  );
}

function Amount({
  legend,
  value,
  onChange,
}: {
  legend: string;
  value: Draft;
  onChange: (value: Draft) => void;
}) {
  const { t } = useTranslation("desk");
  return (
    <fieldset>
      <legend className="mb-2 text-lg font-semibold">{legend}</legend>
      <div className="grid grid-cols-3 gap-2">
        {(["none", "percent", "dinars"] as const).map((kind) => (
          <Choice
            key={kind}
            on={value.kind === kind}
            onClick={() => onChange({ kind, value: kind === value.kind ? value.value : "" })}
            className="justify-center"
          >
            {kind === "none" ? t("pay_none") : kind === "percent" ? "%" : t("pay_dinars")}
          </Choice>
        ))}
      </div>
      {value.kind !== "none" && (
        <div className="mt-3">
          <TextInput
            label={t("pay_amount")}
            inputMode="numeric"
            maxLength={value.kind === "percent" ? 3 : 7}
            suffix={value.kind === "percent" ? "%" : t("pay_dinars")}
            value={value.value}
            onChange={(next) => onChange({ ...value, value: next })}
          />
        </div>
      )}
    </fieldset>
  );
}
