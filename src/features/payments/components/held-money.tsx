import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Loader } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { TextInput } from "@/features/desk/components/form-parts";
import { useDeskDate } from "@/features/desk/desk-date";
import { money } from "@/features/desk/queries/businesses";
import { getSalonMoney, saveBankAccount } from "@/features/payments/api/salon-money.functions";
import { useTranslation } from "@/lib/i18n/hooks";

/** What clients paid online: what is ready, where it goes every week, and what already went. */
export function HeldMoney({ businessId }: { businessId: string }) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const [changing, setChanging] = useState(false);
  const held = useQuery({
    queryKey: ["salon-money", businessId],
    queryFn: () => getSalonMoney({ data: { businessId } }),
    // Only the owner may see it: anyone else simply does not get this part.
    retry: false,
  });
  if (!held.data) return null;
  const { ready, coming, minimum, account, payouts } = held.data;

  return (
    <section>
      <h2 className="mb-3 text-h3">{t("held_title")}</h2>
      <div className="rounded-3xl border bg-card p-5">
        <p className="text-lg">{t("held_ready")}</p>
        <p className="text-h1">{money(ready, "DZD")}</p>
        {coming > 0 && (
          <p className="mt-3 flex justify-between gap-3 border-t pt-3">
            {t("held_coming")}
            <span className="shrink-0 font-semibold">{money(coming, "DZD")}</span>
          </p>
        )}
        <p className="mt-3 text-muted-foreground">
          {t("held_when", { v1: money(minimum, "DZD") })}
          {account && ` ${t("held_to", { v1: account.end })}.`}
        </p>
        {changing ? (
          <BankForm businessId={businessId} onDone={() => setChanging(false)} />
        ) : (
          <Button
            variant={account ? "outline" : "lime"}
            size="lg"
            className="mt-4 w-full"
            onClick={() => setChanging(true)}
          >
            {t(account ? "bank_change" : "bank_add")}
          </Button>
        )}
      </div>
      {payouts.length > 0 && (
        <>
          <h3 className="mb-2 mt-5 text-lg font-semibold">{t("sent_before")}</h3>
          <ul className="space-y-2">
            {payouts.map((payout) => (
              <li key={payout.id} className="flex justify-between gap-3 text-lg">
                {payout.status === "paid"
                  ? show.shortDay(payout.paid_at ?? payout.created_at)
                  : t("sent_waiting")}
                <span className="shrink-0 font-semibold">{money(payout.amount, "DZD")}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function BankForm({ businessId, onDone }: { businessId: string; onDone: () => void }) {
  const { t } = useTranslation("desk");
  const queryClient = useQueryClient();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [rib, setRib] = useState("");
  const save = useMutation({
    mutationFn: () =>
      saveBankAccount({
        data: { businessId, firstName: firstName.trim(), lastName: lastName.trim(), rib },
      }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["salon-money", businessId] });
      toast.success(t("saved"));
      onDone();
    },
    onError: () => toast.error(t("error")),
  });
  const missing = 20 - rib.length;

  return (
    <form
      className="mt-4 space-y-4 border-t pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        save.mutate();
      }}
    >
      <TextInput label={t("bank_first")} maxLength={60} value={firstName} onChange={setFirstName} />
      <TextInput label={t("bank_last")} maxLength={60} value={lastName} onChange={setLastName} />
      <div>
        <TextInput
          label={t("bank_rib")}
          dir="ltr"
          inputMode="numeric"
          value={rib}
          onChange={(value) => setRib(value.slice(0, 20))}
        />
        {/* Read back in groups, the way it is printed on a cheque. */}
        <p aria-live="polite" className="mt-2 min-h-6 text-muted-foreground">
          {rib && missing > 0 ? (
            t("bank_left", { v1: missing })
          ) : (
            <bdi dir="ltr" className="font-semibold tabular-nums">
              {rib.replace(/^(\d{3})(\d{5})(\d{10})(\d{2})$/, "$1 $2 $3 $4")}
            </bdi>
          )}
        </p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" size="lg" onClick={onDone}>
          {t("back")}
        </Button>
        <Button
          type="submit"
          variant="lime"
          size="lg"
          disabled={
            save.isPending ||
            missing > 0 ||
            firstName.trim().length < 2 ||
            lastName.trim().length < 2
          }
        >
          {save.isPending && <Loader className="animate-spin" />}
          {t("save")}
        </Button>
      </div>
    </form>
  );
}
