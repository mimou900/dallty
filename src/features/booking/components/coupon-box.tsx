import { useState } from "react";

import { Tag, X } from "@/components/icons";
import type { BookingFlow } from "@/features/booking/use-booking-flow";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

/** One button, because few people have a code. The field opens in its place. */
export function CouponBox({ flow }: { flow: BookingFlow }) {
  const { t: tc } = useTranslation("client");
  const { lang } = useLocale();
  const { promo, coupon, setCoupon, setPromo, setCouponError, applyCoupon, couponError } = flow;
  const [open, setOpen] = useState(Boolean(coupon));

  function clear() {
    setCoupon("");
    setPromo(null);
    setCouponError(null);
    setOpen(false);
  }

  if (promo)
    return (
      <p className="mt-4 flex min-h-12 items-center gap-3 rounded-2xl bg-primary-surface ps-4 font-semibold">
        <Tag aria-hidden className="size-5 shrink-0" />
        <span role="status" className="min-w-0 flex-1 py-2">
          {tc("applied_you_save", {
            v1: promo.code,
            v2: formatMoney(promo.discount, flow.currency, lang),
          })}
        </span>
        <button
          type="button"
          onClick={clear}
          aria-label={tc("coupon_remove")}
          className="grid size-12 shrink-0 place-items-center"
        >
          <X aria-hidden className="size-5" />
        </button>
      </p>
    );

  if (!open)
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="press mt-4 inline-flex min-h-12 items-center gap-2.5 rounded-2xl border border-dashed border-foreground/30 px-4 font-semibold"
      >
        <Tag aria-hidden className="size-5" />
        {tc("coupon_add")}
      </button>
    );

  return (
    <form
      className="mt-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (coupon.trim()) applyCoupon.mutate();
      }}
    >
      <label htmlFor="coupon" className="mb-2 block font-semibold">
        {tc("coupon_code")}
      </label>
      <div className="flex gap-2">
        <input
          id="coupon"
          autoFocus
          value={coupon}
          maxLength={40}
          onChange={(e) => {
            setCoupon(e.target.value);
            setCouponError(null);
          }}
          autoComplete="off"
          autoCapitalize="characters"
          aria-invalid={Boolean(couponError)}
          aria-describedby="coupon-problem"
          className="field min-w-0 flex-1 font-semibold uppercase"
        />
        <button
          type="submit"
          disabled={!coupon.trim() || applyCoupon.isPending}
          className="press min-h-12 shrink-0 rounded-2xl bg-secondary px-5 font-semibold disabled:opacity-50"
        >
          {applyCoupon.isPending ? tc("checking") : tc("apply")}
        </button>
      </div>
      <p
        id="coupon-problem"
        role="alert"
        className="mt-2 text-sm font-semibold text-destructive empty:hidden"
      >
        {couponError}
      </p>
    </form>
  );
}
