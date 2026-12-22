import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";

import { Choices } from "@/components/desk/desk-ui";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { formatMoney } from "@/lib/countries";
import { useDeskError, useRefreshAppointments } from "@/lib/desk";
import { markCashPayment } from "@/lib/financial.functions";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

type Reason = "tip" | "extra_service" | "discount_adjustment" | "other";

/**
 * Records money received in cash. The expected amount is always recomputed on the server; when
 * the amount typed here differs from it, a reason is required (tip, extra service, discount...).
 */
export function CashPaymentForm({
  bookingId,
  expectedAmount,
  currency,
  onDone,
}: {
  bookingId: string;
  expectedAmount: number;
  currency: string;
  onDone: () => void;
}) {
  const { t } = useTranslation("desk");
  const { lang } = useLocale();
  const refresh = useRefreshAppointments();
  const explain = useDeskError();
  const markPaid = useServerFn(markCashPayment);
  const [received, setReceived] = useState(String(expectedAmount));
  const [reason, setReason] = useState<Reason | "">("");
  const [note, setNote] = useState("");

  const diff = Math.round((Number(received || 0) - expectedAmount) * 100) / 100;
  const different = Math.abs(diff) > 0.005;
  const reasons: Reason[] =
    diff > 0 ? ["tip", "extra_service", "other"] : ["discount_adjustment", "other"];
  const chosen = different && reason && reasons.includes(reason) ? reason : undefined;
  const ready = Number(received) > 0 && (!different || (chosen && (chosen !== "other" || note)));

  const submit = useMutation({
    mutationFn: () =>
      markPaid({
        data: {
          bookingId,
          receivedAmount: Number(received),
          differenceReason: chosen,
          differenceNote: note.trim() || undefined,
        },
      }),
    onSuccess: () => {
      toast.success(t("payment_saved"));
      refresh();
      onDone();
    },
    onError: (e) =>
      toast.error(
        e instanceof Error && e.message.includes("ALREADY_FULLY_PAID")
          ? t("already_paid")
          : explain(e),
      ),
  });

  return (
    <form
      className="space-y-4 pb-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) submit.mutate();
      }}
    >
      <p>{t("price_is", { amount: formatMoney(expectedAmount, currency, lang) })}</p>
      <div>
        <label htmlFor="cash-received" className="mb-1.5 block text-sm font-semibold">
          {t("amount_received")}
        </label>
        <input
          id="cash-received"
          type="number"
          inputMode="decimal"
          step="0.01"
          min="0"
          value={received}
          onChange={(e) => setReceived(e.target.value)}
          className="field"
        />
      </div>
      {different && Number(received) > 0 && (
        <div>
          <p className="mb-2 text-sm font-semibold">{t(diff > 0 ? "why_more" : "why_less")}</p>
          <Choices
            label={t(diff > 0 ? "why_more" : "why_less")}
            value={reason}
            onChange={setReason}
            options={reasons.map((r) => ({ value: r, label: t(`reason_${r}`) }))}
          />
          {chosen === "other" && (
            <input
              value={note}
              onChange={(e) => setNote(e.target.value)}
              maxLength={500}
              aria-label={t("note")}
              placeholder={t("write_reason")}
              className="field mt-3"
            />
          )}
        </div>
      )}
      <Button
        type="submit"
        variant="lime"
        size="lg"
        className="w-full"
        disabled={!ready || submit.isPending}
      >
        {t("save_payment")}
      </Button>
    </form>
  );
}

export function CashPaymentDialog({
  open,
  onOpenChange,
  ...form
}: {
  bookingId: string;
  expectedAmount: number;
  currency: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation("desk");
  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title={t("take_payment")}>
      <CashPaymentForm {...form} onDone={() => onOpenChange(false)} />
    </ResponsiveSheet>
  );
}
