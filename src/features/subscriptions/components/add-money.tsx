import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Loader } from "@/components/icons";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { Choice, Problem, TextInput } from "@/features/desk/components/form-parts";
import { money } from "@/features/desk/queries/businesses";
import type { OnlineMethod } from "@/features/payments/online-methods";
import { addToBalance } from "@/features/subscriptions/api/balance.functions";
import { TOPUP } from "@/features/subscriptions/balance";
import { OnlineWays } from "@/features/subscriptions/components/pay-ways";
import { useMissing } from "@/hooks/use-missing";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

/** Puts money on the salon's balance: how much, then how. */
export function AddMoney({
  businessId,
  missing,
  onDone,
}: {
  businessId: string;
  /** What the plan they were paying still needs. */
  missing?: number;
  onDone: () => void;
}) {
  const { t } = useTranslation("desk");
  const { lang } = useLocale();
  const queryClient = useQueryClient();
  const first = missing && missing > TOPUP.min ? Math.ceil(missing / 100) * 100 : null;
  const ideas = [...new Set([...(first ? [first] : []), ...TOPUP.ideas])].slice(0, 4);
  const [amount, setAmount] = useState(String(first ?? 1500));
  const [method, setMethod] = useState<OnlineMethod | null>(null);
  const value = Number(amount);
  const say = (dinars: number) => money(dinars, "DZD");

  const { problem, check } = useMissing<"bal_limits" | "bal_choose_way">();
  const go = useMutation({
    mutationFn: () => addToBalance({ data: { businessId, amount: value, method: method!, lang } }),
    onSuccess: async ({ url }) => {
      if (url) return window.location.assign(url);
      toast.success(t("bal_added"));
      await queryClient.invalidateQueries({ queryKey: ["admin-billing", businessId] });
      onDone();
    },
    onError: () => toast.error(t("plan_unpaid")),
  });

  return (
    <form
      className="flex flex-1 flex-col"
      onSubmit={(event) => {
        event.preventDefault();
        const ok = check([
          ["amount", !(value >= TOPUP.min && value <= TOPUP.max) && "bal_limits"],
          ["method", !method && "bal_choose_way"],
        ]);
        if (ok) go.mutate();
      }}
    >
      <div className="space-y-6 pb-6">
        <section>
          <h2 className="mb-3 text-h3">{t("bal_how_much")}</h2>
          <div className="grid grid-cols-2 gap-2">
            {ideas.map((idea) => (
              <Choice
                key={idea}
                on={value === idea}
                onClick={() => setAmount(String(idea))}
                className="min-h-16 justify-center text-xl"
              >
                {say(idea)}
              </Choice>
            ))}
          </div>
          <div className="mt-4">
            <TextInput
              field="amount"
              label={t("bal_other")}
              dir="ltr"
              inputMode="numeric"
              maxLength={6}
              suffix={t("pay_dinars")}
              value={amount}
              onChange={setAmount}
            />
            <p
              className={cn(
                "mt-2 text-muted-foreground",
                problem("amount") && "font-semibold text-destructive",
              )}
            >
              {t("bal_limits", { v1: say(TOPUP.min), v2: say(TOPUP.max) })}
            </p>
          </div>
        </section>
        <section data-field="method" className="scroll-mt-24 space-y-2">
          <h2 id="add-way" className="mb-3 text-h3">
            {t("plan_how")}
          </h2>
          <div role="radiogroup" aria-labelledby="add-way" className="space-y-2">
            <OnlineWays
              amount={value >= TOPUP.min ? value : null}
              currency="DZD"
              value={method}
              onChange={setMethod}
            />
          </div>
          <Problem message={method ? null : problem("method")} />
        </section>
        <p className="text-lg text-muted-foreground">{t("bal_note")}</p>
      </div>
      <ActionBar>
        <Button
          type="submit"
          variant="lime"
          size="lg"
          className="w-full text-lg"
          disabled={go.isPending || go.isSuccess}
        >
          {(go.isPending || go.isSuccess) && <Loader className="animate-spin" />}
          {t("bal_go", { v1: say(value || 0) })}
        </Button>
      </ActionBar>
    </form>
  );
}
