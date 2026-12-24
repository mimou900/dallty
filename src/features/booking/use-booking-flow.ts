import { ANY_SPECIALIST, isSalonCalendar } from "@/features/booking/any-specialist";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import { useTranslation } from "@/lib/i18n/hooks";
import { CONFIRM_STEP, PAYMENT_STEP, STEP_KEYS } from "@/features/booking/booking-steps";
import { useBookingSelection } from "@/features/booking/use-booking-selection";
import { useBusinessProfile } from "@/features/business/use-business-profile";
import { useBookingCatalogue } from "@/features/booking/use-booking-catalogue";
import { useBookingTimes } from "@/features/booking/use-booking-times";
import { useBookingCustomer } from "@/features/booking/use-booking-customer";
import { useApplyCoupon, useCoupon } from "@/features/booking/use-coupon";
import { useBookingHold } from "@/features/booking/use-booking-hold";
import { useWaitlist } from "@/features/booking/use-waitlist";
import type { DepositRule } from "@/features/booking/deposit";
import type { PayWith } from "@/features/payments/pay-with";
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
    slot,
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

  // A real salon we list that has not joined yet. Clients book and pay as usual, but what they
  // send is always a request. Once it has an owner this is
  // false and its bookings are its own, with nothing to change.
  const notJoined = Boolean(business && !business.owner_id);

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

  const { identityLoading, identityComplete, needsPhone, profileQuery } = useBookingCustomer();

  // Signing in and "your details" are steps only for someone who still has to do them. Decided
  // once, so the number of steps does not change under them when they are done.
  const [asksInfo, setAsksInfo] = useState(false);
  useEffect(() => {
    if (tab === "book" && !identityLoading && !identityComplete) setAsksInfo(true);
  }, [tab, identityLoading, identityComplete]);

  const couponLine = useCoupon();
  const { promo, coupon, setCoupon, setCouponError, sayProblem, couponError } = couponLine;

  // A price nobody knows yet cannot be paid online.
  const listPrice = service ? Number(service.discount_price ?? service.price) : 0;
  const ownPrice = serviceId ? chosenMember?.own_prices[serviceId] : undefined;
  const noPrice = Boolean(service) && (ownPrice ?? listPrice) === 0;
  const [chosenPay, setPayWith] = useState<PayWith | null>(null);
  // Known once a time is kept: this client pays a deposit first, so "at the salon" is not there.
  const [deposit, setDeposit] = useState<DepositRule | null>(null);
  const payWith = noPrice ? "salon" : (chosenPay ?? (deposit ? null : "salon"));

  const {
    hold,
    changeHold,
    resetHold,
    bookingPhase,
    exitBlocker,
    bookingResult,
    setBookingErrorCode,
    setBookingPhase,
    holdSecondsLeft,
    bookingErrorCode,
    confirmBooking,
  } = useBookingHold({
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
    payWith: payWith ?? "salon",
  });
  useEffect(() => {
    setDeposit(hold?.deposit ?? null);
    if (hold?.deposit) setPayWith((now) => (now === "salon" ? null : now));
  }, [hold?.holdId, hold?.deposit]);
  // A coupon that pays for everything leaves nothing to ask.
  const owesDeposit = deposit && !(promo && promo.final <= 0) ? deposit : null;
  const applyCoupon = useApplyCoupon(couponLine, hold, changeHold);
  // Once a time is kept, its price is the one the server wrote down.
  const basePrice = hold?.totalPrice ?? ownPrice ?? listPrice;

  const staffMember =
    // Who has the appointment: given by "any professional", or by that person's own coupon.
    // Nobody at a salon that has not joined has been given it yet.
    staffQuery.data?.find((m) => m.id === hold?.staffId && staffId && !notJoined) ??
    chosenMember ??
    null;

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
    Boolean(slot) && (!user || bookingPhase === "held" || bookingPhase === "holding"),
    // This step has its own buttons.
    false,
    !owesDeposit || (payWith !== null && !noPrice),
    !owesDeposit || (payWith !== null && !noPrice),
  ][step];

  function next() {
    if (step < CONFIRM_STEP) setStep(step + 1);
  }

  /** One step back. The client's own step passes by itself, so it is not a place to go back to. */
  function back() {
    setStep(step === PAYMENT_STEP ? 3 : step - 1);
  }

  // Prices and times always follow the business's own country settings.
  const currency = business?.currency ?? "AED";

  const businessTz = business?.timezone ?? undefined;

  const instant = !notJoined && business?.booking_confirmation === "automatic";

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
    noPrice,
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
    businessTz,
    holdSecondsLeft,
    identityLoading,
    identityComplete,
    bookingResult,
    bookingErrorCode,
    confirmBooking,
    promo,
    basePrice,
    coupon,
    setCoupon,
    setCouponError,
    clearCoupon: couponLine.clearCoupon,
    couponPerson: couponLine.couponPerson,
    applyCoupon: () => hold && applyCoupon.mutate(hold.holdId),
    couponBusy: applyCoupon.isPending || !hold,
    couponError,
    payWith,
    setPayWith,
    deposit: owesDeposit,
    canContinue,
    next,
    back,
    asksInfo,
    instant,
    businessQuery,
    selectedBranchId,
    needsBranchChoice,
    branchId,
  };
}

export type BookingFlow = ReturnType<typeof useBookingFlow>;
