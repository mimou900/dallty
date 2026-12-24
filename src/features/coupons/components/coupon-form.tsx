import { useRef, useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader } from "@/components/icons";

import { deleteCoupon, saveCoupon, type Coupon } from "@/features/coupons/api/coupons.functions";
import { cleanCode, newCode } from "@/features/coupons/coupon";
import {
  Choice,
  Choices,
  DeleteButton,
  OnOff,
  Problem,
  TextInput,
} from "@/features/desk/components/form-parts";
import { dayFromKey, dayKey } from "@/features/desk/desk-date";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { useUnsaved } from "@/hooks/use-unsaved";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";

/** Until the last minute of that day. */
const endOf = (key: string) => {
  const end = dayFromKey(key);
  end.setHours(23, 59, 59, 0);
  return end.toISOString();
};

/** A coupon. Once made, its code and discount stay: clients were promised them. */
export function CouponForm({
  businessId,
  coupon,
  onDone,
}: {
  businessId: string;
  coupon: Coupon | null;
  onDone: () => void;
}) {
  const { t } = useTranslation("desk");
  const [code, setCode] = useState(coupon?.code ?? "");
  const [type, setType] = useState<"percent" | "fixed">(coupon?.type ?? "percent");
  const [value, setValue] = useState(coupon ? String(coupon.value) : "");
  const [maxUses, setMaxUses] = useState(coupon?.maxUses ? String(coupon.maxUses) : "");
  const [minAmount, setMinAmount] = useState(coupon?.minAmount ? String(coupon.minAmount) : "");
  const [until, setUntil] = useState(coupon?.endsAt ? dayKey(new Date(coupon.endsAt)) : "");
  const [isActive, setActive] = useState(coupon?.isActive ?? true);
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState<NamespaceKeyMap["desk"] | null>(null);

  const page = useRef<HTMLFormElement>(null);
  const now = JSON.stringify([code, type, value, maxUses, minAmount, until, isActive]);
  const [before] = useState(now);
  const leaveFreely = useUnsaved(now !== before, () => page.current?.requestSubmit());

  const failed = (err: unknown) => {
    const text = err instanceof Error ? err.message : "";
    setAsking(false);
    setProblem(
      text.includes("COUPON_CODE_TAKEN")
        ? "cpn_taken"
        : text.includes("COUPON_IN_USE")
          ? "cpn_in_use"
          : "error",
    );
  };
  const save = useMutation({
    mutationFn: () =>
      saveCoupon({
        data: {
          businessId,
          id: coupon?.id,
          code,
          type,
          value: Number(value),
          minAmount: Number(minAmount) || 0,
          maxUses: Number(maxUses) || null,
          endsAt: until ? endOf(until) : null,
          isActive,
        },
      }),
    onSuccess: () => {
      leaveFreely();
      toast.success(t("saved"));
      onDone();
    },
    onError: failed,
  });
  const remove = useMutation({
    mutationFn: () => deleteCoupon({ data: { businessId, id: coupon!.id } }),
    onSuccess: () => {
      leaveFreely();
      onDone();
    },
    onError: failed,
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    const amount = Number(value);
    const missing: NamespaceKeyMap["desk"] | null =
      code.length < 3
        ? "cpn_need_code"
        : !amount || (type === "percent" && amount > 100)
          ? "cpn_need_value"
          : null;
    setProblem(missing);
    if (!missing) save.mutate();
  }

  return (
    <form ref={page} noValidate onSubmit={submit} className="flex flex-1 flex-col gap-6">
      {coupon ? (
        <OnOff label={t("cpn_works")} on={isActive} onChange={setActive} />
      ) : (
        <>
          <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2">
            <TextInput
              label={t("cpn_code")}
              value={code}
              maxLength={20}
              dir="ltr"
              className="font-semibold uppercase"
              onChange={(next) => setCode(cleanCode(next))}
            />
            <Choice on={false} className="h-14" onClick={() => setCode(newCode())}>
              {t("cpn_suggest")}
            </Choice>
          </div>
          <Choices
            legend={t("cpn_kind")}
            options={[
              { value: "percent", label: t("cpn_percent") },
              { value: "fixed", label: t("cpn_fixed") },
            ]}
            value={[type]}
            onToggle={setType}
          />
          <TextInput
            label={t("cpn_value")}
            value={value}
            inputMode="numeric"
            maxLength={type === "percent" ? 3 : 6}
            suffix={type === "percent" ? "%" : t("pay_dinars")}
            onChange={setValue}
          />
        </>
      )}
      <label className="block">
        <span className="mb-2 block text-lg font-semibold">{t("cpn_ends")}</span>
        <input
          type="date"
          value={until}
          min={dayKey(new Date())}
          onChange={(e) => setUntil(e.target.value)}
          className="field h-14 text-lg"
        />
      </label>
      <TextInput
        label={t("cpn_max")}
        value={maxUses}
        inputMode="numeric"
        maxLength={5}
        onChange={setMaxUses}
      />
      <TextInput
        label={t("cpn_min")}
        value={minAmount}
        inputMode="numeric"
        maxLength={6}
        suffix={t("pay_dinars")}
        onChange={setMinAmount}
      />
      <p className="text-muted-foreground">{t("cpn_rules")}</p>
      {coupon && coupon.uses === 0 && (
        <DeleteButton
          asking={asking}
          busy={remove.isPending}
          onAsk={setAsking}
          onDelete={() => remove.mutate()}
        />
      )}
      <ActionBar>
        <Problem message={problem} />
        <Button
          type="submit"
          variant="lime"
          size="lg"
          className="w-full"
          disabled={save.isPending || remove.isPending}
        >
          {save.isPending && <Loader className="animate-spin" />}
          {t("save")}
        </Button>
      </ActionBar>
    </form>
  );
}
