import { useEffect, useRef, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  savePendingBooking,
  readPendingBooking,
  clearPendingBooking,
} from "@/features/booking/pending-booking";
import { useAuth } from "@/features/auth/use-auth";
import { useTranslation } from "@/lib/i18n/hooks";
import { type TabId } from "@/features/booking/booking-steps";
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

  // Set when the customer left to sign in with a slot already chosen.
  const [autoConfirm, setAutoConfirm] = useState(false);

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
      (saved.autoConfirm ||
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
    const canAutoConfirm = Boolean(pending.autoConfirm && pending.slot && user);
    if (canAutoConfirm) {
      // Left signed out with a slot already chosen and ready to go — resume and confirm
      // automatically, the same "finish what I started before the sign-in detour" promise
      // this mechanism has always made. Keep the intent stored until the booking actually
      // lands, so a refresh during confirmation resumes instead of losing the slot.
      setStep(4);
      setAutoConfirm(true);
      toast.info(tc("signed_in_confirming_your_booking"));
    } else if (user) {
      // Already signed in — this is a plain refresh/reconnect, not a sign-in detour. Never
      // silently confirm on their behalf; just land as close as possible to where they were.
      // Anything past "Your Info" needs a real hold, which any refresh always loses along with
      // all other component state — step 4 recreates one automatically (see the
      // auto-create-hold effect near createHold's declaration) and the identityComplete effect
      // advances straight back to Confirm the moment it lands, so this is at most one extra
      // beat on the way back, never a dead end.
      setStep(Math.min(pending.step, 4));
      clearPendingBooking();
    } else {
      // Signed out, not a resume-and-confirm — land on the actual step they'd reached, never
      // jump ahead of a selection they hadn't made yet (e.g. no specialist chosen shouldn't
      // skip straight to Time). Capped at 4: past that needs a signed-in session either way,
      // which is exactly what step 4 itself asks for.
      setStep(Math.min(pending.step, 4));
      clearPendingBooking();
      toast.info(tc("picked_up_where_you_left_off"));
    }
  }, [businessSlug, authLoading, user, rebookServiceId, rebookStaffId]);

  function stashBooking() {
    savePendingBooking({
      businessId: businessSlug,
      serviceId,
      staffId,
      day,
      slot,
      step,
      // Only meaningful for the signed-out -> OAuth round trip ("I'd already decided, confirm
      // automatically once I'm back") — never set while already signed in, where the same
      // mechanism now also runs just to survive a plain refresh; auto-confirming someone's
      // booking behind their back because their connection blipped would be a real regression.
      autoConfirm: Boolean(!user && slot && serviceId && staffId && step >= 4),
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
    autoConfirm,
    slot,
    setAutoConfirm,
    setTab,
    setServiceId,
    stashBooking,
    setDayWindowOffset,
  };
}

export type BookingSelection = ReturnType<typeof useBookingSelection>;
