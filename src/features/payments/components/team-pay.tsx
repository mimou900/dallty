import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Loader } from "@/components/icons";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { Choice, TextInput } from "@/features/desk/components/form-parts";
import { money } from "@/features/desk/queries/businesses";
import {
  type listTeamPay,
  saveTeamPay,
  type PayAmount,
} from "@/features/payments/api/salon-money.functions";
import { useTranslation } from "@/lib/i18n/hooks";

export type PayRule = NonNullable<Awaited<ReturnType<typeof listTeamPay>>>[number];

type Draft = { kind: "none" | "percent" | "dinars"; value: string };
const draftOf = (amount: PayAmount): Draft =>
  amount ? { kind: amount.kind, value: String(amount.value) } : { kind: "none", value: "" };
const amountOf = ({ kind, value }: Draft): PayAmount =>
  kind === "none" || !Number(value) ? null : { kind, value: Number(value) };
const isDone = ({ kind, value }: Draft) =>
  kind === "none" || (Number(value) > 0 && (kind === "dinars" || Number(value) <= 100));

/** What someone earns on each service, and what the salon takes off every time it pays them. */
export function PayForm({
  businessId,
  person,
  onDone,
}: {
  businessId: string;
  person: PayRule;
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

  // Said with a real example, so a wrong number is seen before it is saved.
  const each = amountOf(share);
  const theirs = each && Math.min(1000, each.kind === "percent" ? each.value * 10 : each.value);

  return (
    <form
      className="flex flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <div className="space-y-7 pb-6">
        <div>
          <Amount legend={t("pay_share")} value={share} onChange={setShare} />
          {theirs !== null && isDone(share) && (
            <p className="mt-3 rounded-2xl bg-primary-surface p-4 text-lg">
              {t("tm_example", {
                v1: money(1000, "DZD"),
                v2: money(theirs, "DZD"),
                v3: money(1000 - theirs, "DZD"),
              })}
            </p>
          )}
        </div>
        <Amount legend={t("pay_minus")} value={deduction} onChange={setDeduction} />
      </div>
      <ActionBar>
        <Button
          type="submit"
          variant="lime"
          size="lg"
          className="w-full text-lg"
          disabled={save.isPending || !isDone(share) || !isDone(deduction)}
        >
          {save.isPending && <Loader className="animate-spin" />}
          {t("save")}
        </Button>
      </ActionBar>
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
