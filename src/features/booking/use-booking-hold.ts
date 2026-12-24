import { useEffect, useRef, useState } from "react";
import { useBlocker, useNavigate } from "@tanstack/react-router";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { clearPendingBooking } from "@/features/booking/pending-booking";
import { useAuth } from "@/features/auth/use-auth";
import { useTranslation } from "@/lib/i18n/hooks";
import {
  createBookingHold,
  confirmBookingHold,
  cancelBookingHold,
} from "@/features/booking/api/booking-engine.functions";
import { INFO_STEP, PAYMENT_STEP } from "@/features/booking/booking-steps";
import type { BusinessPageSearch } from "@/features/booking/booking-steps";
import { type BookingPhase } from "@/features/booking/booking-phase";
import { type HoldState } from "@/features/booking/booking-phase";
import { extractBookingErrorCode } from "@/features/booking/booking-errors";
import { bookingErrorMessage } from "@/features/booking/booking-errors";
import { deviceLook } from "@/features/booking/device-look";
import { sendSoon } from "@/features/notifications/send-soon";
import { ANY_SPECIALIST } from "@/features/booking/any-specialist";
import type { BookingSelection } from "@/features/booking/use-booking-selection";
import type { BookingCustomer } from "@/features/booking/use-booking-customer";
import type { BookingCatalogue } from "@/features/booking/use-booking-catalogue";
import type { BusinessProfile } from "@/features/business/use-business-profile";
import type { PayWith } from "@/features/payments/pay-with";
import type { CouponLine } from "@/features/booking/use-coupon";
import { couponProblemIn } from "@/features/coupons/coupon";

/** A phone that loses its connection can wait forever for an answer. Trying again is safe. */
function inTime<T>(request: Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const id = setTimeout(() => reject(new Error("NETWORK_ERROR")), 25_000);
    request.then(resolve, reject).finally(() => clearTimeout(id));
  });
}

/**
 * Holding a time and confirming it: IDLE -> HOLDING -> HELD -> CONFIRMING -> SUCCESS, with
 * HOLD_EXPIRED / SLOT_UNAVAILABLE / ERROR side exits. The browser never decides availability,
 * price or status; every change here follows an answer from the server.
 */
export function useBookingHold({
  step,
  setStep,
  tab,
  staffId,
  slot,
  identityLoading,
  identityComplete,
  service,
  branchId,
  business,
  promo,
  coupon,
  sayProblem,
  payWith,
}: Pick<BookingSelection, "step" | "setStep" | "tab" | "staffId" | "slot"> &
  Pick<BookingCustomer, "identityLoading" | "identityComplete"> &
  Pick<BookingCatalogue, "service"> &
  Pick<BusinessProfile, "branchId" | "business"> &
  Pick<CouponLine, "promo" | "coupon" | "sayProblem"> & {
    payWith: PayWith;
  }) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { t: tb } = useTranslation("booking");
  const navigate = useNavigate();

  // Briefly holds the just-confirmed booking's reference before the full-screen success
  // takeover (every booking is a signed-in customer now, so that takeover always fires).
  const [bookingResult, setBookingResult] = useState<{
    id: string;
    reference: string;
    status: string;
  } | null>(null);

  const [bookingPhase, setBookingPhase] = useState<BookingPhase>("idle");

  const [hold, setHold] = useState<HoldState | null>(null);

  const [bookingErrorCode, setBookingErrorCode] = useState<string | null>(null);

  useEffect(() => {
    if (step !== INFO_STEP || identityLoading) return;
    if (identityComplete) setStep(PAYMENT_STEP);
  }, [step, identityLoading, identityComplete]);

  // Generated once per hold, reused across every confirm retry for that hold so a flaky
  // connection or a double-tap can never create two bookings (withIdempotency, server-side).
  const idempotencyKeyRef = useRef<string | null>(null);

  const [nowTick, setNowTick] = useState(() => Date.now());

  useEffect(() => {
    if (bookingPhase !== "held" && bookingPhase !== "confirming") return;
    const id = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [bookingPhase]);

  // Purely cosmetic — the server re-checks hold_expires_at itself at confirm time regardless.
  const holdSecondsLeft = hold
    ? Math.max(0, Math.floor((new Date(hold.expiresAt).getTime() - nowTick) / 1000))
    : 0;

  useEffect(() => {
    if (bookingPhase === "held" && hold && holdSecondsLeft <= 0) setBookingPhase("hold_expired");
  }, [bookingPhase, hold, holdSecondsLeft]);

  // Best-effort release if the customer navigates away entirely (closes the tab, goes back to
  // search) while still holding a slot — not required for correctness (the hold expires on its
  // own regardless), just frees the slot for other customers sooner.
  const holdRef = useRef<HoldState | null>(null);

  const bookingPhaseRef = useRef(bookingPhase);

  useEffect(() => {
    holdRef.current = hold;
  }, [hold]);

  useEffect(() => {
    bookingPhaseRef.current = bookingPhase;
  }, [bookingPhase]);

  /** Grows with every choice: an answer about a time that is no longer the chosen one is dropped. */
  const attempt = useRef(0);
  /** One request at a time, so an older one never takes the time a newer one asks for. */
  const lastRequest = useRef<Promise<unknown>>(Promise.resolve());

  useEffect(() => {
    return () => {
      attempt.current += 1;
      if (holdRef.current && bookingPhaseRef.current !== "success") releaseHold(holdRef.current);
    };
  }, []);

  // Asked before leaving from the moment a service is chosen, until the booking is made.
  // The browser asks in its own words when the tab is closed or refreshed.
  const inProgress = tab === "book" && step >= 1 && bookingPhase !== "success";
  const exitBlocker = useBlocker({
    shouldBlockFn: ({ current, next }) =>
      inProgress &&
      (next.pathname !== current.pathname || (next.search as BusinessPageSearch).tab !== "book"),
    enableBeforeUnload: () => inProgress,
    withResolver: true,
  });

  /** Best-effort — frees the slot for other customers a little sooner. The hold's own expiry
   * is what actually guarantees release, so a lost request here is never a correctness issue. */
  function releaseHold(target: HoldState | null) {
    if (!target) return;
    cancelBookingHold({ data: { holdId: target.holdId } }).catch(() => {});
  }

  function resetHold() {
    attempt.current += 1;
    releaseHold(hold);
    setHold(null);
    setBookingPhase("idle");
    setBookingErrorCode(null);
    idempotencyKeyRef.current = null;
  }

  const createHold = useMutation({
    mutationFn: async (params: { staffId: string | null; startsAt: string }) => {
      if (!service || !branchId) throw new Error("INVALID_BOOKING_CONTEXT");
      const payload = {
        businessId: business!.id,
        branchId,
        serviceIds: [service.id],
        staffId: params.staffId === ANY_SPECIALIST ? null : params.staffId,
        startsAt: params.startsAt,
        look: deviceLook(),
      };
      const mine = attempt.current;
      const request = lastRequest.current.then(() =>
        // Changed their mind while the one before was still being answered.
        mine === attempt.current ? inTime(createBookingHold({ data: payload })) : null,
      );
      lastRequest.current = request.catch(() => {});
      return await request;
    },
    onMutate: () => ({ mine: attempt.current }),
    onSuccess: (result, _, { mine }) => {
      if (mine !== attempt.current) {
        releaseHold(result as HoldState | null);
        return;
      }
      setHold(result as HoldState);
      idempotencyKeyRef.current = crypto.randomUUID();
      setBookingPhase("held");
    },
    onError: (error, _, context) => {
      if (context && context.mine !== attempt.current) return;
      const code = extractBookingErrorCode(error);
      setBookingErrorCode(code);
      setBookingPhase(
        code === "SLOT_UNAVAILABLE"
          ? "slot_unavailable"
          : code === "CUSTOMER_ACCOUNT_REQUIRED"
            ? "account_blocked"
            : "error",
      );
      // Signing in took a while and the time is gone, or it could not be held: choose again.
      setStep(3);
      queryClient.invalidateQueries({ queryKey: ["slots"] });
    },
  });

  // The page moves on as soon as a time is picked, and the time is held meanwhile. Picked while
  // signed out, it is held once the client is signed in, while they fill in what is missing.
  useEffect(() => {
    if (!user || !service || !branchId || !slot || hold || bookingPhase !== "idle") return;
    setBookingPhase("holding");
    setBookingErrorCode(null);
    createHold.mutate({ staffId, startsAt: slot });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, service, branchId, staffId, slot, hold, bookingPhase]);

  const confirmBooking = useMutation({
    mutationFn: async () => {
      if (!hold) throw new Error("BOOKING_NOT_FOUND");
      if (!idempotencyKeyRef.current) idempotencyKeyRef.current = crypto.randomUUID();
      const couponCode = promo ? coupon.trim() : undefined;
      return await inTime(
        confirmBookingHold({
          data: {
            holdId: hold.holdId,
            idempotencyKey: idempotencyKeyRef.current,
            couponCode,
            payOnline: payWith !== "salon",
          },
        }),
      );
    },
    onMutate: () => {
      setBookingPhase("confirming");
      setBookingErrorCode(null);
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["slots"] });
      queryClient.invalidateQueries({ queryKey: ["availability-summary"] });
      queryClient.invalidateQueries({ queryKey: ["day-availability"] });
      clearPendingBooking();
      setBookingPhase("success");
      sendSoon();
      // Nothing is booked yet: the time is kept, and the payment makes the appointment.
      if (data.status === "held" && payWith !== "salon") {
        void navigate({
          to: "/pay",
          search: { booking: data.id, method: payWith },
          replace: true,
          ignoreBlocker: true,
        });
        return;
      }
      setBookingResult({ id: data.id, reference: data.reference, status: data.status });
      queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["booking-profile"] });
    },
    onError: (error) => {
      const code = extractBookingErrorCode(error);
      setBookingErrorCode(code);
      if (code === "HOLD_EXPIRED") {
        setBookingPhase("hold_expired");
        setHold(null);
        clearPendingBooking();
        return;
      }
      if (code === "BOOKING_ALREADY_CONFIRMED") {
        // A duplicate submission landed after the first one already went through (e.g. a
        // retried request racing its own earlier success) — this IS the success case.
        // Its status is not in this answer, so show the bookings list instead of guessing.
        setBookingPhase("success");
        // Already booked: nothing is lost, so skip the "leave without finishing?" warning.
        void navigate({ to: "/bookings", ignoreBlocker: true });
        return;
      }
      if (code === "CUSTOMER_ACCOUNT_REQUIRED") {
        setBookingPhase("account_blocked");
        return;
      }
      const couponProblem = couponProblemIn(code);
      if (couponProblem) {
        // Someone took the last use a moment ago. The time is still kept: back to the price,
        // now without the discount, for them to decide.
        idempotencyKeyRef.current = crypto.randomUUID();
        sayProblem(couponProblem);
        setBookingPhase("held");
        setBookingErrorCode(null);
        setStep(PAYMENT_STEP);
        return;
      }
      setBookingPhase("error");
      toast.error(bookingErrorMessage(code, tb));
    },
  });

  return {
    /** The time being kept: with whom, and at what price. */
    hold,
    changeHold: (change: Partial<HoldState>) => setHold((now) => now && { ...now, ...change }),
    resetHold,
    bookingPhase,
    exitBlocker,
    bookingResult,
    setBookingErrorCode,
    setBookingPhase,
    holdSecondsLeft,
    bookingErrorCode,
    confirmBooking,
  };
}

export type BookingHold = ReturnType<typeof useBookingHold>;
