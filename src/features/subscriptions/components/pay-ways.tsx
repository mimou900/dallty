import type { ReactNode } from "react";

import { Check, CreditCard, Wallet, type Icon } from "@/components/icons";
import { useCardPrice } from "@/features/payments/components/payment-options";
import type { OnlineMethod } from "@/features/payments/online-methods";
import { PAY_LABEL, useOnlineMethods } from "@/features/payments/pay-with";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

const WAYS: { method: OnlineMethod; icon: Icon }[] = [
  { method: "edahabia_cib", icon: Wallet },
  { method: "card", icon: CreditCard },
];

/** One way to pay, chosen by tapping the whole line. */
export function Way({
  icon: IconFor,
  label,
  sub,
  on,
  off = false,
  onClick,
}: {
  icon: Icon;
  label: string;
  sub?: ReactNode;
  on: boolean;
  off?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      disabled={off}
      onClick={onClick}
      className={cn(
        "press flex min-h-18 w-full items-center gap-4 rounded-2xl border bg-card px-4 py-3 text-start disabled:opacity-60",
        on && "border-primary bg-primary-surface",
      )}
    >
      <IconFor aria-hidden className="size-7 shrink-0" />
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-semibold">{label}</span>
        {sub && <span className="block text-muted-foreground">{sub}</span>}
      </span>
      <span
        aria-hidden
        className={cn(
          "grid size-7 shrink-0 place-items-center rounded-full border-2",
          on && "border-primary bg-primary text-primary-foreground",
        )}
      >
        {on && <Check className="size-4" weight="bold" />}
      </span>
    </button>
  );
}

/** Edahabia or CIB, and card, with the price in euros. One that cannot be used says why. */
export function OnlineWays({
  amount,
  currency,
  value,
  onChange,
}: {
  amount: number | null;
  currency: string;
  value: string | null;
  onChange: (method: OnlineMethod) => void;
}) {
  const { t } = useTranslation("client");
  const { lang } = useLocale();
  const { on, away } = useOnlineMethods();
  const euros = useCardPrice(on.includes("card") ? amount : null, currency);
  return WAYS.filter(({ method }) => on.includes(method) || away.includes(method)).map(
    ({ method, icon }) => (
      <Way
        key={method}
        icon={icon}
        label={t(PAY_LABEL[method])}
        sub={
          away.includes(method)
            ? t("pay_away")
            : method === "card" && euros
              ? t("pay_euro", { v1: formatMoney(euros.total, "EUR", lang) })
              : null
        }
        on={value === method}
        off={away.includes(method)}
        onClick={() => onChange(method)}
      />
    ),
  );
}
