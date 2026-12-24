import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { format } from "date-fns";
import { toast } from "sonner";
import { savePendingBooking, readPendingBooking } from "@/features/booking/pending-booking";
import { useAuth } from "@/features/auth/use-auth";
import { useTranslation } from "@/lib/i18n/hooks";
import { INFO_STEP, type TabId } from "@/features/booking/booking-steps";
import type { BusinessPageSearch } from "@/features/booking/booking-steps";

/**
 * What the customer has picked so far, kept in the URL and in storage so a refresh or a
 * sign-in detour never loses it.
 */
export function useBookingSelection(
  businessSlug: string,
  {
    book: bookIntent,
    tab: tabParam,
    service: rebookServiceId,
    staff: rebookStaffId,
  }: BusinessPageSearch,
) {
  const { user, loading: authLoading } = useAuth();
  const navigate = useNavigate();
  const { t: tc } = useTranslation("client");

  // Tab lives in the URL so deep links, refreshes and the back button all work.
  const tab: TabId = tabParam ?? (bookIntent ? "book" : "overview");

  const setTab = (id: TabId) =>
    navigate({
      to: "/business/$businessSlug",
      params: { businessSlug },
      search: (prev) => ({ ...prev, tab: id }),
    });

  const [step, setStep] = useState(0);

  const [serviceId, setServiceId] = useState<string | null>(null);

  const [staffId, setStaffId] = useState<string | null>(null);

  const [day, setDay] = useState<string>(format(new Date(), "yyyy-MM-dd"));

  const [slot, setSlot] = useState<string | null>(null);

  // How far ahead the date picker's "next 30 days" paging has moved past today. Reset
  // whenever the specialist/service changes so a new selection starts back at today
  // instead of stranding the customer on a page from an unrelated availability window.
  const [dayWindowOffset, setDayWindowOffset] = useState(0);

  useEffect(() => {
    setDayWindowOffset(0);
  }, [staffId, serviceId]);

  const restored = useRef(false);

  // Coming back from sign-in, OR just recovering from a plain refresh/dropped connection
  // while already signed in: pick the booking up as close as possible to where it was left,
  // never a dead restart from Service.
  useEffect(() => {
    if (authLoading || restored.current) return;
    restored.current = true;
    const saved = readPendingBooking(businessSlug);
    // A link that names a service or a person ("Book with Amina") wins over an
    // older half-finished booking, unless that one is mid sign-in.
    const pending =
      saved &&
      (saved.signingIn ||
        ((!rebookServiceId || saved.serviceId === rebookServiceId) &&
          (!rebookStaffId || saved.staffId === rebookStaffId)))
        ? saved
        : null;
    if (!pending) {
      if (rebookServiceId || rebookStaffId) {
        if (rebookServiceId) setServiceId(rebookServiceId);
        if (rebookStaffId) setStaffId(rebookStaffId);
        setTab("book");
        setStep(rebookServiceId ? (rebookStaffId ? 2 : 1) : 0);
      }
      return;
    }
    if (pending.serviceId) setServiceId(pending.serviceId);
    if (pending.staffId) setStaffId(pending.staffId);
    if (pending.day) setDay(pending.day);
    if (pending.slot) setSlot(pending.slot);
    setTab("book");
    // As close as possible to where they were, and never confirmed on their behalf. After the
    // time comes the client's own step: it asks for what is missing, or moves on by itself once
    // the time is held again.
    setStep(Math.min(pending.step, pending.slot ? INFO_STEP : 3));
    if (!user) toast.info(tc("picked_up_where_you_left_off"));
  }, [businessSlug, authLoading, user, rebookServiceId, rebookStaffId]);

  function stashBooking() {
    savePendingBooking({
      businessId: businessSlug,
      serviceId,
      staffId,
      day,
      slot,
      step,
      signingIn: Boolean(!user && slot && serviceId && staffId && step >= INFO_STEP),
    });
  }

  // Keep the choice mirrored to storage continuously — both signed out (so signing in from
  // anywhere comes back to this exact slot) and signed in (so an accidental refresh or a
  // dropped connection mid-flow doesn't throw away service/specialist/date/slot progress).
  useEffect(() => {
    if (authLoading || !restored.current) return;
    if (!serviceId && !staffId && !slot) return;
    stashBooking();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, authLoading, businessSlug, serviceId, staffId, day, slot, step]);

  return {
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
  };
}

export type BookingSelection = ReturnType<typeof useBookingSelection>;
