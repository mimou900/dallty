import { byPopularity, popularServices } from "@/features/business/popular-services";
import { useMemo } from "react";
import { useQuery, useQueries } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { type DayAvailability } from "@/features/booking/components/availability-calendar";
import {
  getBusinessPublicStaff,
  getBusinessAvailabilityOverview,
  getStaffDayAvailability,
} from "@/features/business/api/business-detail.functions";
import type { BusinessProfile } from "@/features/business/use-business-profile";
import type { BookingSelection } from "@/features/booking/use-booking-selection";

/**
 * Services and specialists, with how many openings each one really has.
 */
export function useBookingCatalogue({
  business,
  branchId,
  staffId,
  serviceId,
  rebookStaffId,
  notJoined,
}: Pick<BusinessProfile, "business" | "branchId"> &
  Pick<BookingSelection, "staffId" | "serviceId"> & {
    rebookStaffId?: string;
    notJoined: boolean;
  }) {
  const servicesQuery = useQuery({
    queryKey: ["services", business?.id],
    enabled: Boolean(business?.id),
    queryFn: async () => {
      const popular = popularServices(business!.id);
      const { data, error } = await supabase
        .from("services")
        .select("*")
        .eq("business_id", business!.id)
        .eq("is_active", true)
        .order("price");
      if (error) throw error;
      return byPopularity(data, await popular);
    },
  });

  const staffQuery = useQuery({
    queryKey: ["staff", business?.id],
    enabled: Boolean(business?.id),
    queryFn: async () => getBusinessPublicStaff({ data: { businessId: business!.id } }),
  });

  // Coming from a professional's page: only what that person does.
  const chosenPro =
    rebookStaffId && staffId === rebookStaffId
      ? staffQuery.data?.find((m) => m.id === staffId)
      : undefined;

  const bookableServices = (servicesQuery.data ?? []).filter(
    (s) => notJoined || !chosenPro || chosenPro.service_ids?.includes(s.id),
  );

  // 0 means "on request": it is not the lowest price.
  const prices = (servicesQuery.data ?? [])
    .map((x) => Number(x.discount_price ?? x.price))
    .filter((price) => price > 0);

  const fromPrice = prices.length > 0 ? Math.min(...prices) : null;

  /**
   * Open-slot counts for every specialist ↔ service pair over the next two
   * weeks, so we can show what's really bookable instead of an empty time step.
   */
  const availabilityQuery = useQuery({
    queryKey: ["availability-summary", business?.id, branchId],
    enabled: Boolean(business?.id && branchId) && !notJoined,
    queryFn: async () =>
      getBusinessAvailabilityOverview({
        data: { businessId: business!.id, branchId: branchId!, days: 14 },
      }),
  });

  const availability = availabilityQuery.data ?? [];

  /** Availability of one specialist for one service. */
  const pairInfo = (staff: string, service: string | null) =>
    service
      ? availability.find((a) => a.staff_id === staff && a.service_id === service)
      : undefined;

  /** Bookability of a service across every specialist who performs it. */
  const serviceInfo = (service: string) => {
    const rows = availability.filter((a) => a.service_id === service);
    return {
      specialists: rows.length,
      withHours: rows.filter((r) => r.has_schedule).length,
      openSlots: rows.reduce((sum, r) => sum + Number(r.open_slots ?? 0), 0),
    };
  };

  /** Only specialists who actually perform the chosen service.
   * Memoized: this feeds useQueries below, which needs a referentially
   * stable array or it treats every render as a brand-new query set. */
  const eligibleStaff = useMemo(
    () =>
      (staffQuery.data ?? []).filter(
        (m) => !serviceId || (m.service_ids ?? []).includes(serviceId),
      ),
    [staffQuery.data, serviceId],
  );

  /** Average rating per specialist, for the specialist cards. */
  const staffRatingQuery = useQuery({
    queryKey: ["staff-ratings", business?.id],
    enabled: Boolean(business?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reviews")
        .select("staff_id, rating")
        .eq("business_id", business!.id)
        .eq("is_hidden", false)
        .not("staff_id", "is", null);
      if (error) throw error;
      return data ?? [];
    },
    staleTime: 60_000,
  });

  const staffRatings = useMemo(() => {
    const acc = new Map<string, { avg: number; count: number }>();
    for (const r of staffRatingQuery.data ?? []) {
      if (!r.staff_id) continue;
      const prev = acc.get(r.staff_id) ?? { avg: 0, count: 0 };
      const count = prev.count + 1;
      acc.set(r.staff_id, { avg: (prev.avg * prev.count + Number(r.rating)) / count, count });
    }
    return acc;
  }, [staffRatingQuery.data]);

  /** First open day per eligible specialist for the chosen service.
   * The `queries` array passed to useQueries must be referentially stable
   * across renders that don't actually change the input — otherwise the
   * observer treats it as a new query set every render, which (confirmed
   * live: a real, pre-existing bug this project surfaced for the first time
   * once a real business had real services/staff/availability to render
   * against) causes a continuous request loop, not just a wasted re-render. */
  const nextAvailableQueriesConfig = useMemo(
    () =>
      eligibleStaff.map((m) => ({
        queryKey: ["day-availability", m.id, serviceId, branchId],
        enabled: Boolean(serviceId && branchId),
        queryFn: async () =>
          (await getStaffDayAvailability({
            data: { staffId: m.id, branchId: branchId!, serviceId: serviceId!, days: 14 },
          })) as DayAvailability[],
      })),
    [eligibleStaff, serviceId, branchId],
  );

  const nextAvailableQueries = useQueries({ queries: nextAvailableQueriesConfig });

  const nextAvailableByStaff = useMemo(() => {
    const map = new Map<string, string>();
    eligibleStaff.forEach((m, i) => {
      const rows = nextAvailableQueries[i]?.data ?? [];
      const first = rows.find((d) => d.status === "open" || d.status === "limited");
      if (first) map.set(m.id, first.day);
    });
    return map;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nextAvailableQueries.map((q) => q.dataUpdatedAt).join(","), eligibleStaff.length]);

  const service = servicesQuery.data?.find((s) => s.id === serviceId) ?? null;

  const staffMember = staffQuery.data?.find((s) => s.id === staffId) ?? null;

  return {
    service,
    staffQuery,
    staffMember,
    servicesQuery,
    staffRatings,
    fromPrice,
    chosenPro,
    bookableServices,
    serviceInfo,
    availabilityQuery,
    eligibleStaff,
    pairInfo,
    nextAvailableByStaff,
  };
}

export type BookingCatalogue = ReturnType<typeof useBookingCatalogue>;
