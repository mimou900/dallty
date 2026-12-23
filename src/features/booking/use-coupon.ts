import { useEffect, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { useTranslation } from "@/lib/i18n/hooks";
import { checkPromoCode } from "@/features/business/api/business-detail.functions";
import type { BookingCatalogue } from "@/features/booking/use-booking-catalogue";
import type { BusinessProfile } from "@/features/business/use-business-profile";
import type { BookingSelection } from "@/features/booking/use-booking-selection";

/**
 * The optional discount code on the last step.
 */
export function useCoupon({
  service,
  business,
  serviceId,
}: Pick<BookingCatalogue, "service"> &
  Pick<BusinessProfile, "business"> &
  Pick<BookingSelection, "serviceId">) {
  const { t: tc } = useTranslation("client");

  // Optional coupon, applied only on the confirmation step.
  const basePrice = service ? Number(service.discount_price ?? service.price) : 0;

  const [coupon, setCoupon] = useState("");

  const [promo, setPromo] = useState<{
    id: string;
    code: string;
    discount: number;
    final: number;
  } | null>(null);

  const [couponError, setCouponError] = useState<string | null>(null);

  const applyCoupon = useMutation({
    mutationFn: async () => {
      const code = coupon.trim();
      if (!code) throw new Error(tc("coupon_enter"));
      const row = await checkPromoCode({
        data: { businessId: business!.id, code, amount: basePrice },
      });
      if (!row || !row.valid || !row.promotion_id) {
        const reason =
          row?.reason === "expired"
            ? tc("coupon_expired")
            : row?.reason === "used_up"
              ? tc("coupon_used_up")
              : row?.reason === "min_amount"
                ? tc("coupon_min_amount")
                : tc("coupon_wrong");
        throw new Error(reason);
      }
      return {
        id: row.promotion_id,
        code: code.toUpperCase(),
        discount: Number(row.discount),
        final: Number(row.final_price),
      };
    },
    onSuccess: (value) => {
      setPromo(value);
      setCouponError(null);
      toast.success(tc("coupon_applied"));
    },
    onError: (error) => {
      setPromo(null);
      setCouponError(error instanceof Error ? error.message : tc("coupon_check_failed"));
    },
  });

  // A changed service invalidates any applied discount.
  useEffect(() => {
    setPromo(null);
    setCouponError(null);
  }, [serviceId]);

  return {
    promo,
    coupon,
    basePrice,
    setCoupon,
    setPromo,
    setCouponError,
    applyCoupon,
    couponError,
  };
}

export type BookingCoupon = ReturnType<typeof useCoupon>;
