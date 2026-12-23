import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import { listBookingContacts } from "@/features/booking/api/booking-contacts.functions";
import { useMyStaffRecord } from "@/features/desk/queries/staff";

export type BookingStatus = "pending" | "confirmed" | "completed" | "cancelled";

/** Customer name and phone per booking id, for the bookings the caller may see. */
export function useBookingContacts(businessIds: string[], from: string, to: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["admin-bookings", "contacts", user?.id, businessIds, from, to],
    enabled: Boolean(user) && businessIds.length > 0,
    queryFn: () => listBookingContacts({ data: { businessIds, from, to } }),
  });
}

export function useManagedBookings(
  businessIds: string[],
  fromISO: string,
  toISO: string,
  onlyStatus?: BookingStatus,
) {
  const { isStaffOnly, staffId } = useMyStaffRecord();
  const onlyMine = isStaffOnly ? staffId : null;

  return useQuery({
    queryKey: ["admin-bookings", businessIds, fromISO, toISO, onlyMine, onlyStatus],
    enabled: businessIds.length > 0 && (!isStaffOnly || Boolean(onlyMine)),
    queryFn: async () => {
      let query = supabase
        .from("bookings")
        .select(
          "id, business_id, branch_id, customer_id, service_id, staff_id, starts_at, ends_at, status, total_price, payment_status, confirmation_status, paid_at, notes, created_at",
        )
        .in("business_id", businessIds)
        .gte("starts_at", fromISO)
        .lte("starts_at", toISO);
      if (onlyMine) query = query.eq("staff_id", onlyMine);
      if (onlyStatus) query = query.eq("status", onlyStatus);
      const { data, error } = await query.order("starts_at");
      if (error) throw error;
      return data;
    },
  });
}
