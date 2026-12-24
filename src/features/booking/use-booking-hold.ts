import { useEffect, useRef, useState } from "react";
import { useBlocker, useNavigate } from "@tanstack/react-router";
import { useQueryClient, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { clearPendingBooking } from "@/features/booking/pending-booking";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import { useTranslation } from "@/lib/i18n/hooks";
import { isValidE164 } from "@/lib/phone";
import {
  createBookingHold,
  confirmBookingHold,
  cancelBookingHold,
} from "@/features/booking/api/booking-engine.functions";
import { type BookingPhase } from "@/features/booking/booking-phase";
import { type HoldState } from "@/features/booking/booking-phase";
import { extractBookingErrorCode } from "@/features/booking/booking-errors";
import { bookingErrorMessage } from "@/features/booking/booking-errors";
import { ANY_SPECIALIST } from "@/features/booking/any-specialist";
import type { BookingSelection } from "@/features/booking/use-booking-selection";
import type { BookingCustomer } from "@/features/booking/use-booking-customer";
import type { BookingCatalogue } from "@/features/booking/use-booking-catalogue";
import type { BusinessProfile } from "@/features/business/use-business-profile";
import type { BookingCoupon } from "@/features/booking/use-coupon";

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
  autoConfirm,
  slot,
  setAutoConfirm,
  identityLoading,
  identityComplete,
  needsPhone,
  phoneE164,
  needsInlineName,
  customerDraft,
  phone,
  profileQuery,
  service,
  branchId,
  business,
  promo,
  coupon,
}: Pick<
  BookingSelection,
  "step" | "setStep" | "tab" | "staffId" | "autoConfirm" | "slot" | "setAutoConfirm"
> &
  Pick<
    BookingCustomer,
    | "identityLoading"
    | "identityComplete"
    | "needsPhone"
    | "phoneE164"
    | "needsInlineName"
    | "customerDraft"
    | "phone"
    | "profileQuery"
  > &
  Pick<BookingCatalogue, "service"> &
  Pick<BusinessProfile, "branchId" | "business"> &
  Pick<BookingCoupon, "promo" | "coupon">) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { t: tb } = useTranslation("booking");
  const navigate = useNavigate();
  const { t: tc } = useTranslation("client");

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
    if (step !== 4 || identityLoading) return;
    if (identityComplete) setStep(5);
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

  useEffect(() => {
    return () => {
      if (holdRef.current && bookingPhaseRef.current !== "success") releaseHold(holdRef.current);
    };
  }, []);

  // Warn before losing real progress -- reaching the Time step means a slot was actually
  // picked (or is about to be), which is the point real work starts being at risk. Nothing to
  // lose before that (still just browsing services/specialists/dates), and nothing to lose
  // after a successful confirmation either. `enableBeforeUnload` also wires up the browser's
  // own (unstylable, but real) confirmation for an actual tab close or refresh -- this custom
  // modal only covers in-app navigation (clicking Home, Search, the back button, etc.).
  const joined = Boolean(business?.owner_id);
  const hasBookingProgress = joined && tab === "book" && step >= 3 && bookingPhase !== "success";

  const exitBlocker = useBlocker({
    shouldBlockFn: () => hasBookingProgress,
    enableBeforeUnload: hasBookingProgress,
    withResolver: true,
  });

  /** Best-effort — frees the slot for other customers a little sooner. The hold's own expiry
   * is what actually guarantees release, so a lost request here is never a correctness issue. */
  function releaseHold(target: HoldState | null) {
    if (!target) return;
    cancelBookingHold({ data: { holdId: target.holdId } }).catch(() => {});
  }

  function resetHold() {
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
      };
      return await createBookingHold({ data: payload });
    },
    onMutate: () => {
      setBookingPhase("holding");
      setBookingErrorCode(null);
    },
    onSuccess: (result) => {
      setHold(result as HoldState);
      idempotencyKeyRef.current = crypto.randomUUID();
      setBookingPhase("held");
      setStep(4);
    },
    onError: (error) => {
      const code = extractBookingErrorCode(error);
      setBookingErrorCode(code);
      setBookingPhase(
        code === "SLOT_UNAVAILABLE"
          ? "slot_unavailable"
          : code === "CUSTOMER_ACCOUNT_REQUIRED"
            ? "account_blocked"
            : "error",
      );
      queryClient.invalidateQueries({ queryKey: ["slots"] });
      if (code !== "SLOT_UNAVAILABLE" && code !== "CUSTOMER_ACCOUNT_REQUIRED") {
        toast.error(bookingErrorMessage(code, tb));
      }
    },
  });

  // A time slot picked while signed out (see the Time step's onClick above) advances straight
  // to step 4 without creating a hold. The moment inline sign-in succeeds and `user` lands,
  // create the hold now, through the same authenticated path a returning customer uses — then
  // let the normal step-by-step flow continue (profile completion, payment, explicit confirm)
  // rather than skipping ahead. Distinct from the `autoConfirm` effect below, which is only
  // for the OAuth-redirect-and-fully-resume case and deliberately also auto-confirms.
  useEffect(() => {
    // A salon that has not joined has nobody to keep a time for.
    if (autoConfirm || !joined) return;
    if (!user || !service || !slot || hold) return;
    if (bookingPhase !== "idle" || createHold.isPending) return;
    createHold.mutate({ staffId, startsAt: slot });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, service, staffId, slot, hold, bookingPhase, autoConfirm, joined]);

  const confirmBooking = useMutation({
    mutationFn: async () => {
      if (!hold) throw new Error("BOOKING_NOT_FOUND");
      if (!idempotencyKeyRef.current) idempotencyKeyRef.current = crypto.randomUUID();
      const couponCode = promo ? coupon.trim() : undefined;
      if (needsPhone && !isValidE164(phoneE164)) {
        throw new Error("Add a valid phone number to confirm");
      }
      if (needsInlineName && !customerDraft.name.trim()) {
        throw new Error("Add your name to confirm");
      }
      if (needsPhone || needsInlineName) {
        const profileUpdates: { phone?: string; country_code?: string; full_name?: string } = {};
        if (needsPhone) {
          profileUpdates.phone = phoneE164;
          profileUpdates.country_code = phone.countryCode;
        }
        if (needsInlineName) profileUpdates.full_name = customerDraft.name.trim();
        const { error: profileError } = await supabase
          .from("profiles")
          .update(profileUpdates)
          .eq("id", user!.id);
        if (profileError) throw profileError;
      }
      return await confirmBookingHold({
        data: {
          holdId: hold.holdId,
          idempotencyKey: idempotencyKeyRef.current,
          customerPhone: needsPhone ? phoneE164 : undefined,
          couponCode,
        },
      });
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
      setAutoConfirm(false);
      setBookingPhase("success");
      setBookingResult({ id: data.id, reference: data.reference, status: data.status });
      queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["booking-profile"] });
    },
    onError: (error) => {
      const code = extractBookingErrorCode(error);
      setBookingErrorCode(code);
      setAutoConfirm(false);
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
      setBookingPhase("error");
      toast.error(bookingErrorMessage(code, tb));
    },
  });

  // Finish the booking the customer started before the sign-in detour: create the hold now
  // that they're authenticated, then confirm it, same two-step flow as a live customer.
  useEffect(() => {
    if (!autoConfirm || !joined || !user || !service || !slot) return;
    if (!profileQuery.isSuccess) return;
    if (needsPhone) {
      setAutoConfirm(false);
      clearPendingBooking();
      setStep(4);
      toast.info(tc("add_your_phone_number_to_finish"));
      return;
    }
    if (bookingPhase === "idle" && !createHold.isPending) {
      createHold.mutate({ staffId, startsAt: slot });
      return;
    }
    if (bookingPhase === "held" && !confirmBooking.isPending && !confirmBooking.isSuccess) {
      setAutoConfirm(false);
      confirmBooking.mutate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoConfirm, user, service, staffId, slot, needsPhone, profileQuery.isSuccess, bookingPhase]);

  return {
    /** Who has the appointment, once "any professional" has been given to someone. */
    heldStaffId: hold?.staffId ?? null,
    resetHold,
    bookingPhase,
    exitBlocker,
    bookingResult,
    setBookingErrorCode,
    setBookingPhase,
    createHold,
    holdSecondsLeft,
    bookingErrorCode,
    confirmBooking,
  };
}

export type BookingHold = ReturnType<typeof useBookingHold>;
