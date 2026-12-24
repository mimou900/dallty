import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";

import type { HoldState } from "@/features/booking/booking-phase";
import { applyCoupon as applyOnServer } from "@/features/coupons/api/coupons.functions";
import { useTranslation } from "@/lib/i18n/hooks";

type Promo = { id: string; code: string; discount: number; final: number };
type Person = { id: string; name: string };

/** What stands on the coupon line. */
export function useCoupon() {
  const { t: tc } = useTranslation("client");
  const [coupon, setCoupon] = useState("");
  const [promo, setPromo] = useState<Promo | null>(null);
  const [couponError, setCouponError] = useState<string | null>(null);
  /** The professional the code belongs to: who has the appointment now, or who is busy then. */
  const [couponPerson, setCouponPerson] = useState<Person | null>(null);

  function sayProblem(problem: string, person?: Person | null) {
    setPromo(null);
    setCouponPerson(problem === "COUPON_PERSON_BUSY" ? (person ?? null) : null);
    const v1 = person?.name ?? "";
    setCouponError(
      problem === "COUPON_EXPIRED"
        ? tc("coupon_expired")
        : problem === "COUPON_USED_UP"
          ? tc("coupon_used_up")
          : problem === "COUPON_ALREADY_USED"
            ? tc("coupon_already_used")
            : problem === "COUPON_MIN_AMOUNT"
              ? tc("coupon_min_amount")
              : problem === "COUPON_PERSON_BUSY"
                ? tc("coupon_person_busy", { v1 })
                : problem === "COUPON_PERSON_SERVICE"
                  ? tc("coupon_person_service", { v1 })
                  : problem === "TOO_MANY_TRIES"
                    ? tc("coupon_too_many")
                    : problem === "COUPON_UNKNOWN" || problem === "COUPON_OTHER_PERSON"
                      ? tc("coupon_wrong")
                      : tc("coupon_check_failed"),
    );
  }

  function clearCoupon() {
    setCoupon("");
    setPromo(null);
    setCouponError(null);
    setCouponPerson(null);
  }

  return {
    coupon,
    setCoupon,
    promo,
    setPromo,
    couponError,
    setCouponError,
    couponPerson,
    setCouponPerson,
    sayProblem,
    clearCoupon,
  };
}

export type CouponLine = ReturnType<typeof useCoupon>;

/** Sends the code for the time being kept. The answer can come with another professional. */
export function useApplyCoupon(
  line: CouponLine,
  hold: HoldState | null,
  changeHold: (change: Partial<HoldState>) => void,
) {
  const { coupon, promo, setPromo, setCouponError, setCouponPerson, sayProblem } = line;

  const applyCoupon = useMutation({
    mutationFn: async (holdId: string) => ({
      holdId,
      answer: await applyOnServer({ data: { bookingId: holdId, code: coupon } }),
    }),
    onSuccess: ({ holdId, answer }) => {
      if (holdId !== current.current) return;
      if (answer.problem !== null)
        return sayProblem(answer.problem, "person" in answer ? answer.person : null);
      if (answer.person) changeHold({ staffId: answer.person.id, totalPrice: answer.price });
      setPromo(answer.promo);
      setCouponError(null);
      setCouponPerson(answer.switched ? answer.person : null);
    },
    onError: () => sayProblem("FAILED"),
  });

  // Another time or service is another price, and maybe another person: the code is asked again.
  const holdId = hold?.holdId ?? null;
  const current = useRef(holdId);
  const hadCode = useRef(false);
  if (promo) hadCode.current = true;
  if (!coupon.trim()) hadCode.current = false;
  useEffect(() => {
    if (current.current === holdId) return;
    current.current = holdId;
    setPromo(null);
    setCouponError(null);
    setCouponPerson(null);
    if (holdId && hadCode.current) applyCoupon.mutate(holdId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [holdId]);

  return applyCoupon;
}
