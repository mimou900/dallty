import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { type DayAvailability } from "@/features/booking/components/availability-calendar";
import {
  getStaffDayAvailability,
  getAvailableSlots,
} from "@/features/business/api/business-detail.functions";
import { ANY_SPECIALIST } from "@/features/booking/any-specialist";
import type { BookingSelection } from "@/features/booking/use-booking-selection";
import type { BusinessProfile } from "@/features/business/use-business-profile";

/**
 * Open days and times for the chosen specialist and service, refreshed live.
 */
export function useBookingTimes({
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
}: Pick<
  BookingSelection,
  "staffId" | "serviceId" | "day" | "step" | "dayWindowOffset" | "setDay" | "setSlot"
> &
  Pick<BusinessProfile, "branchId" | "business"> & { eligibleStaff: { id: string }[] }) {
  const queryClient = useQueryClient();

  /** Whose calendar counts: the chosen person's, or everyone's who does this service. */
  const staffIds =
    staffId === ANY_SPECIALIST ? eligibleStaff.map((m) => m.id) : staffId ? [staffId] : [];

  const slotsQuery = useQuery({
    queryKey: ["slots", staffIds, serviceId, day, branchId],
    enabled: Boolean(staffIds.length && serviceId && branchId && step >= 3),
    queryFn: async () =>
      getAvailableSlots({
        data: { staffId: staffIds, branchId: branchId!, serviceId: serviceId!, day },
      }),
  });

  /**
   * Day-by-day status for the chosen specialist ↔ service, so the calendar can
   * show open / limited / fully booked / closed before a date is tapped.
   * Refetches instantly whenever the specialist or service changes.
   */
  const dayAvailabilityQuery = useQuery({
    queryKey: ["day-availability", staffIds, serviceId, branchId, dayWindowOffset],
    enabled: Boolean(staffIds.length && serviceId && branchId),
    queryFn: async () =>
      (await getStaffDayAvailability({
        data: {
          staffId: staffIds,
          branchId: branchId!,
          serviceId: serviceId!,
          days: dayWindowOffset + 30,
        },
      })) as DayAvailability[],
  });

  const dayStatuses = dayAvailabilityQuery.data ?? [];

  const selectedDayInfo = dayStatuses.find((d) => d.day === day);

  const dayBookable =
    !staffId ||
    !serviceId ||
    dayAvailabilityQuery.isLoading ||
    !selectedDayInfo ||
    selectedDayInfo.status === "open" ||
    selectedDayInfo.status === "limited";

  // Land the customer on the first bookable date instead of a dead day — only on the
  // initial load for this staff/service pair, never after a manual "next 30 days" page
  // (dayWindowOffset > 0), which would otherwise silently yank them back to page one.
  useEffect(() => {
    if (dayWindowOffset > 0 || !dayStatuses.length) return;
    const current = dayStatuses.find((d) => d.day === day);
    if (current && (current.status === "open" || current.status === "limited")) return;
    const first = dayStatuses.find((d) => d.status === "open" || d.status === "limited");
    if (first && first.day !== day) {
      setDay(first.day);
      setSlot(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayAvailabilityQuery.data]);

  // Real-time availability: any booking change for this business refreshes open slots.
  useEffect(() => {
    if (!business?.id) return;
    const channel = supabase
      .channel(`bookings-${business.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "bookings",
          filter: `business_id=eq.${business.id}`,
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["slots"] });
          queryClient.invalidateQueries({ queryKey: ["availability-summary"] });
          queryClient.invalidateQueries({ queryKey: ["day-availability"] });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [business?.id, queryClient]);

  return { dayBookable, dayStatuses, dayAvailabilityQuery, slotsQuery };
}

export type BookingTimes = ReturnType<typeof useBookingTimes>;
