import { ANY_SPECIALIST, isSalonCalendar } from "@/features/booking/any-specialist";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import { useTranslation } from "@/lib/i18n/hooks";
import { STEP_KEYS } from "@/features/booking/booking-steps";
import { useBookingSelection } from "@/features/booking/use-booking-selection";
import { useBusinessProfile } from "@/features/business/use-business-profile";
import { useBookingCatalogue } from "@/features/booking/use-booking-catalogue";
import { useBookingTimes } from "@/features/booking/use-booking-times";
import { useBookingCustomer } from "@/features/booking/use-booking-customer";
import { useCoupon } from "@/features/booking/use-coupon";
import { useBookingHold } from "@/features/booking/use-booking-hold";
import { clearPendingBooking } from "@/features/booking/pending-booking";
import { useWaitlist } from "@/features/booking/use-waitlist";
import type { BusinessPageSearch } from "@/features/booking/booking-steps";
import type { Business } from "@/features/business/fetch-business";

/**
 * Everything a salon page and its booking steps share. The work is done by the smaller hooks
 * it calls; this one puts them together and decides what the page shows next.
 */
export function useBookingFlow(
  businessSlug: string,
  search: BusinessPageSearch,
  initialBusiness: Business | undefined,
) {
  const { user } = useAuth();
  const { t: tc } = useTranslation("client");
  const { staff: rebookStaffId } = search;
  const steps = STEP_KEYS.map((key) => tc(key));

  const {
    staffId,
    serviceId,
    day,
    step,
    dayWindowOffset,
    setDay,
    setSlot,
    setStep,
    tab,
    setStaffId,
    autoConfirm,
    slot,
    setAutoConfirm,
    setTab,
    setServiceId,
    stashBooking,
    setDayWindowOffset,
  } = useBookingSelection(businessSlug, search);

  const {
    business,
    branchId,
    gallery,
    activeBranch,
    businessQuery,
    branchHoursQuery,
    needsBranchChoice,
    selectedBranchId,
    branches,
    setSelectedBranchId,
  } = useBusinessProfile(businessSlug, initialBusiness);

  // A real salon we list that has not joined yet. Clients choose everything as usual, and
  // "Confirm" says that it does not take bookings yet. Once it has an owner this is false and
  // its bookings are real, with nothing to change.
  const notJoined = Boolean(business && !business.owner_id);
  const [refused, setRefused] = useState(false);

  // Links to the reviews (from a finished booking) land on that section.
  const hasBusiness = Boolean(business);
  useEffect(() => {
    if (tab !== "reviews" || !hasBusiness) return;
    const id = setTimeout(() => document.getElementById("reviews")?.scrollIntoView(), 400);
    return () => clearTimeout(id);
  }, [tab, hasBusiness]);

  function startBooking() {
    setStep(0);
    setTab("book");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  const {
    service,
    staffQuery,
    staffMember: chosenMember,
    servicesQuery,
    staffRatings,
    fromPrice,
    chosenPro,
    bookableServices,
    serviceInfo,
    availabilityQuery,
    eligibleStaff: capableStaff,
    pairInfo,
    nextAvailableByStaff,
  } = useBookingCatalogue({ business, branchId, staffId, serviceId, rebookStaffId, notJoined });

  // Who does what is only known once a salon has joined: until then, anyone on its team.
  const eligibleStaff = useMemo(
    () =>
      notJoined
        ? (staffQuery.data ?? []).filter((m) => !isSalonCalendar(m, business!.name))
        : capableStaff,
    [notJoined, staffQuery.data, capableStaff, business],
  );

  /** Selecting a service normally resets the specialist too (a service picked from scratch
   * has no specialist context yet) — EXCEPT when a specialist was already chosen coming in
   * (booking from that specialist's own profile drawer) and still actually performs this
   * service: staying on that specialist is exactly what "Book with [name]" promised, so
   * re-asking "choose a specialist" here would contradict the button the customer just
   * pressed. Either way, day/time and any held slot are stale for a new selection and get
   * cleared. */
  function selectService(id: string) {
    resetHold();
    setServiceId(id);
    const able = notJoined
      ? eligibleStaff
      : (staffQuery.data ?? []).filter((m) => (m.service_ids ?? []).includes(id));
    setSlot(null);
    if (staffId && able.some((m) => m.id === staffId)) {
      setStep(2);
    } else if (notJoined && !able.length) {
      setStaffId(ANY_SPECIALIST);
      setStep(2);
    } else {
      // Any professional, unless they pick someone. With nobody to choose between, the
      // question is skipped.
      setStaffId(able.length === 1 ? able[0].id : able.length ? ANY_SPECIALIST : null);
      setStep(able.length === 1 ? 2 : 1);
    }
  }

  // "Book again" and shared links can name a service only: same default.
  useEffect(() => {
    if (
      tab === "book" &&
      step === 1 &&
      serviceId &&
      !staffId &&
      (eligibleStaff.length || notJoined)
    )
      setStaffId(ANY_SPECIALIST);
  }, [tab, step, serviceId, staffId, eligibleStaff.length, notJoined, setStaffId]);

  /** Selecting a specialist resets the time, then advances to the date step. */
  function selectStaff(id: string) {
    resetHold();
    setStaffId(id);
    setSlot(null);
    setStep(2);
  }

  const { dayBookable, dayStatuses, dayAvailabilityQuery, slots, slotsLoading } = useBookingTimes({
    staffId,
    eligibleStaff,
    serviceId,
    day,
    step,
    dayWindowOffset,
    setDay,
    setSlot,
    branchId,
    business,
    openingHours: notJoined ? (branchHoursQuery.data ?? []) : null,
  });

  // Keep a lightweight "recently viewed" trail for signed-in customers.
  useEffect(() => {
    if (!user || !business?.id) return;
    supabase
      .from("recently_viewed")
      .upsert(
        { user_id: user.id, business_id: business.id, viewed_at: new Date().toISOString() },
        { onConflict: "user_id,business_id" },
      )
      .then(() => undefined);
  }, [user, business?.id]);

  const {
    identityLoading,
    identityComplete,
    needsPhone,
    phoneE164,
    needsInlineName,
    customerDraft,
    phone,
    profileQuery,
    phoneReady,
    nameReady,
    setCustomerDraft,
    setPhone,
  } = useBookingCustomer();

  const {
    promo,
    coupon,
    basePrice,
    setCoupon,
    setPromo,
    setCouponError,
    applyCoupon,
    couponError,
  } = useCoupon({ service, business, serviceId });

  const {
    heldStaffId,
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
  } = useBookingHold({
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
  });

  const staffMember =
    chosenMember ?? staffQuery.data?.find((m) => m.id === heldStaffId && staffId) ?? null;

  const {
    waitlistEntry,
    autoBook,
    setAutoBook,
    requireConfirmation,
    setRequireConfirmation,
    joinWaitlist,
  } = useWaitlist({ staffId, eligibleStaff, serviceId, day, step, branchId, business });

  const canContinue = [
    Boolean(serviceId),
    Boolean(staffId),
    Boolean(day) && dayBookable,
    // The time step advances automatically once its hold succeeds (createHold.onSuccess) —
    // "held" here just guards the sticky-footer Continue button from double-advancing while
    // the hold request for the just-tapped slot is still in flight or already failed.
    Boolean(slot) && (notJoined || bookingPhase === "held"),
    // Signed out: the inline-auth UI has its own send/verify buttons, not this footer, so
    // there's nothing for Continue to gate here until `user` exists.
    Boolean(user) && phoneReady && nameReady,
    true,
  ][step];

  // Booking starts by saying who you are, before any choice is made. Everything after
  // this can count on a signed-in customer with a name and a number.
  const gate =
    tab !== "book" || notJoined
      ? null
      : identityLoading
        ? "loading"
        : !user
          ? "signin"
          : profileQuery.isSuccess && (needsPhone || needsInlineName)
            ? "profile"
            : null;

  function next() {
    if (step < 5) setStep(notJoined && step === 3 ? 5 : step + 1);
  }

  // Nothing is booked at a salon that has not joined, so nobody has to say who they are, and
  // the choices are not kept for later.
  useEffect(() => {
    if (!notJoined || step < 4) return;
    clearPendingBooking();
    if (step === 4) setStep(slot ? 5 : 3);
  }, [notJoined, step, slot, setStep]);

  // Prices and times always follow the business's own country settings.
  const currency = business?.currency ?? "AED";

  const businessTz = business?.timezone ?? undefined;

  const instant = business?.booking_confirmation === "automatic";

  const photos = gallery.data ?? [];

  const canBook = Boolean(servicesQuery.data?.length);

  const sections = [
    {
      id: "services",
      label: tc("services"),
      hide: notJoined && servicesQuery.isSuccess && !canBook,
    },
    {
      id: "team",
      label: tc("meet_the_team"),
      hide: !staffQuery.data?.some((m) => !isSalonCalendar(m, business?.name ?? "")),
    },
    { id: "photos", label: tc("photos"), hide: photos.length < 4 },
    { id: "reviews", label: tc("reviews"), hide: notJoined },
    { id: "info", label: tc("practical_info") },
  ].filter((x) => !x.hide);

  return {
    exitBlocker,
    tab,
    business,
    branchHoursQuery,
    notJoined,
    refused,
    setRefused,
    canBook,
    sections,
    servicesQuery,
    setServiceId,
    setStaffId,
    setSlot,
    setStep,
    setTab,
    staffQuery,
    staffRatings,
    photos,
    activeBranch,
    fromPrice,
    startBooking,
    gate,
    stashBooking,
    profileQuery,
    needsPhone,
    branches,
    setSelectedBranchId,
    step,
    steps,
    chosenPro,
    bookableServices,
    serviceInfo,
    availabilityQuery,
    serviceId,
    selectService,
    currency,
    service,
    eligibleStaff,
    pairInfo,
    staffId,
    nextAvailableByStaff,
    selectStaff,
    staffMember,
    dayWindowOffset,
    setDayWindowOffset,
    dayStatuses,
    dayAvailabilityQuery,
    day,
    resetHold,
    setDay,
    slots,
    slotsLoading,
    waitlistEntry,
    autoBook,
    setAutoBook,
    requireConfirmation,
    setRequireConfirmation,
    joinWaitlist,
    businessSlug,
    bookingPhase,
    setBookingErrorCode,
    setBookingPhase,
    slot,
    createHold,
    businessTz,
    holdSecondsLeft,
    identityLoading,
    needsInlineName,
    customerDraft,
    setCustomerDraft,
    phone,
    setPhone,
    bookingResult,
    bookingErrorCode,
    confirmBooking,
    promo,
    basePrice,
    coupon,
    setCoupon,
    setPromo,
    setCouponError,
    applyCoupon,
    couponError,
    canContinue,
    next,
    phoneReady,
    nameReady,
    instant,
    businessQuery,
    selectedBranchId,
    needsBranchChoice,
    branchId,
  };
}

export type BookingFlow = ReturnType<typeof useBookingFlow>;
