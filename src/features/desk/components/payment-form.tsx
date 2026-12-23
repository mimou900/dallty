import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader, Plus } from "@/components/icons";
import { toast } from "sonner";

import type { BookingItem } from "@/features/desk/use-booking-item";
import { Choices, Problem, TextInput } from "@/features/desk/components/form-parts";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { money, useActiveCurrency } from "@/features/desk/queries/businesses";
import { useManagedServices } from "@/features/desk/queries/services";
import {
  addExtraService,
  collectDepositPayment,
  markCashPayment,
} from "@/features/payments/api/financial.functions";
import { useTranslation } from "@/lib/i18n/hooks";

type Reason = "discount" | "rest_later" | "tip" | "extra";

/** Cash received for one booking. The price is already written: most of the time it is one tap. */
export function PaymentForm({
  item,
  onDone,
  onBack,
}: {
  item: BookingItem;
  onDone: () => void;
  onBack?: () => void;
}) {
  // What was already given (a deposit, a first part) comes off the price.
  const before = useQuery({
    queryKey: ["booking-paid", item.id],
    staleTime: 0,
    gcTime: 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("payments")
        .select("received_amount")
        .eq("booking_id", item.id)
        .in("status", ["paid", "partially_paid"]);
      if (error) throw error;
      return data.reduce((sum, p) => sum + Number(p.received_amount), 0);
    },
  });
  const { t } = useTranslation("desk");
  if (before.isLoading) return <div className="h-40 animate-pulse rounded-3xl bg-muted" />;
  if (before.data === undefined)
    return (
      <div className="space-y-3 text-center">
        <p className="text-lg">{t("load_error")}</p>
        <Button variant="outline" size="lg" onClick={() => void before.refetch()}>
          {t("retry")}
        </Button>
      </div>
    );
  const due = Math.max(0, Math.round((item.price - before.data) * 100) / 100);
  return (
    <Amount key={due} item={item} already={before.data} due={due} onDone={onDone} onBack={onBack} />
  );
}

function Amount({
  item,
  already,
  due,
  onDone,
  onBack,
}: {
  item: BookingItem;
  already: number;
  due: number;
  onDone: () => void;
  onBack?: () => void;
}) {
  const { t } = useTranslation("desk");
  const currency = useActiveCurrency();
  const queryClient = useQueryClient();
  const services = useManagedServices([item.businessId]).data ?? [];
  const [amount, setAmount] = useState(String(due));
  const [reason, setReason] = useState<Reason | null>(null);
  const [ask, setAsk] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  // One key per opened form: a double tap counts once, a second payment still counts.
  const [key, setKey] = useState(() => crypto.randomUUID());

  const received = Number(amount || 0);
  const less = received < due - 0.005;
  const more = received > due + 0.005;
  const options: { value: Reason; label: string }[] = less
    ? [
        { value: "rest_later", label: t("pay_rest_later") },
        { value: "discount", label: t("pay_discount") },
      ]
    : [
        { value: "tip", label: t("pay_tip") },
        { value: "extra", label: t("pay_extra") },
      ];
  const chosen = options.some((o) => o.value === reason) ? reason : null;

  async function save(work: () => Promise<unknown>, after: () => void) {
    setBusy(true);
    try {
      await work();
      toast.success(t("saved"));
      after();
    } catch {
      toast.error(t("error"));
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: ["admin-bookings"] });
      void queryClient.invalidateQueries({ queryKey: ["booking-paid", item.id] });
      void queryClient.invalidateQueries({ queryKey: ["admin-ledger"] });
    }
  }

  function pay() {
    if ((less || more) && !chosen) return setAsk(true);
    const early = new Date(item.startsAt) > new Date();
    void save(
      () =>
        chosen === "rest_later" && early && already === 0
          ? collectDepositPayment({
              data: { bookingId: item.id, receivedAmount: received, idempotencyKey: key },
            })
          : markCashPayment({
              data: {
                bookingId: item.id,
                receivedAmount: received,
                idempotencyKey: key,
                differenceReason:
                  chosen === "tip"
                    ? "tip"
                    : chosen === "extra"
                      ? "extra_service"
                      : chosen === "discount"
                        ? "discount_adjustment"
                        : chosen === "rest_later"
                          ? "other"
                          : undefined,
                differenceNote: chosen === "rest_later" ? "Rest to be paid later" : undefined,
              },
            }),
      onDone,
    );
  }

  if (adding)
    return (
      <div className="space-y-3">
        <p className="text-h3">{t("which_service")}</p>
        {services
          .filter((s) => s.business_id === item.businessId && s.is_active)
          .map((s) => (
            <button
              key={s.id}
              type="button"
              disabled={busy}
              onClick={() =>
                void save(
                  () => addExtraService({ data: { bookingId: item.id, serviceId: s.id } }),
                  () => setAdding(false),
                )
              }
              className="press flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border bg-card px-4 text-start text-lg font-semibold disabled:opacity-60"
            >
              {s.name}
              <span className="shrink-0">{money(s.price ?? 0, currency)}</span>
            </button>
          ))}
        <Button variant="outline" size="lg" className="w-full" onClick={() => setAdding(false)}>
          {t("back")}
        </Button>
      </div>
    );

  return (
    <div className="space-y-4">
      {already > 0 && (
        <p className="text-lg">{t("pay_already", { v1: money(already, currency) })}</p>
      )}
      <TextInput
        label={t("pay_how_much")}
        inputMode="numeric"
        maxLength={7}
        value={amount}
        onChange={(v) => {
          setAmount(v);
          setKey(crypto.randomUUID());
        }}
        suffix={currency}
      />
      {received > 0 && (less || more) && (
        <>
          <Choices
            legend={t(less ? "pay_why_less" : "pay_why_more")}
            options={options}
            value={chosen ? [chosen] : []}
            onToggle={(v) => {
              setReason(v);
              setKey(crypto.randomUUID());
            }}
          />
          <Problem message={ask && !chosen ? "pay_choose" : null} />
        </>
      )}
      <Button
        variant="lime"
        size="lg"
        className="w-full"
        disabled={busy || received <= 0}
        onClick={pay}
      >
        {busy && <Loader className="animate-spin" />}
        {t("pay_got")}
      </Button>
      <Button variant="outline" size="lg" className="w-full" onClick={() => setAdding(true)}>
        <Plus /> {t("pay_add_service")}
      </Button>
      {onBack && (
        <Button variant="ghost" size="lg" className="w-full" onClick={onBack}>
          {t("back")}
        </Button>
      )}
    </div>
  );
}
