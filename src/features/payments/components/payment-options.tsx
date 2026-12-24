import { CreditCard, Store, Wallet, type Icon } from "@/components/icons";
import { takesCurrency, type OnlineMethod } from "@/features/payments/online-methods";
import { PAY_LABEL, useOnlineMethods, type PayWith } from "@/features/payments/pay-with";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { cn } from "@/lib/utils";

type ClientKey = NamespaceKeyMap["client"];

const ONLINE: { method: OnlineMethod; icon: Icon; also?: ClientKey }[] = [
  { method: "edahabia_cib", icon: Wallet },
  // One page for both, so one choice: it shows the phone's own button by itself.
  { method: "card", icon: CreditCard, also: "pay_phone" },
];

/** How to pay. What cannot be used yet is shown and says why, so nobody looks for it. */
export function PaymentOptions({
  labelledBy,
  currency,
  value,
  onChange,
  atSalon = false,
  noPrice = false,
}: {
  labelledBy: string;
  currency: string;
  value: PayWith | null;
  onChange: (value: PayWith) => void;
  atSalon?: boolean;
  /** The salon tells the price on the day, so there is no amount to pay now. */
  noPrice?: boolean;
}) {
  const { t } = useTranslation("client");
  const { data: on = [] } = useOnlineMethods();

  const option = (method: PayWith, IconFor: Icon, sub: string | null, off: ClientKey | null) => (
    <label
      key={method}
      className={cn(
        "flex min-h-18 items-center gap-4 px-5 py-3",
        !off && "cursor-pointer",
        value === method && "bg-primary-surface",
      )}
    >
      <IconFor aria-hidden className={cn("size-6 shrink-0", off && "text-muted-foreground")} />
      <span className="min-w-0 flex-1">
        <span className={cn("block font-semibold", off && "text-muted-foreground")}>
          {t(PAY_LABEL[method])}
        </span>
        {sub && <span className="block text-sm text-muted-foreground">{sub}</span>}
      </span>
      {off && (
        <span className="max-w-28 shrink-0 rounded-2xl bg-secondary px-2.5 py-1 text-center text-xs font-semibold">
          {t(off)}
        </span>
      )}
      <input
        type="radio"
        name="payment"
        disabled={Boolean(off)}
        checked={value === method}
        onChange={() => onChange(method)}
        className={off ? "sr-only" : "size-5 shrink-0 accent-primary"}
      />
    </label>
  );

  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      className="mt-5 divide-y overflow-hidden rounded-3xl border bg-card"
    >
      {atSalon && option("salon", Store, t("pay_salon_sub"), null)}
      {ONLINE.filter(({ method }) => takesCurrency(method, currency)).map(
        ({ method, icon, also }) =>
          option(
            method,
            icon,
            also ? t(also) : null,
            !on.includes(method) ? "pay_soon" : noPrice ? "price_on_request" : null,
          ),
      )}
    </div>
  );
}
