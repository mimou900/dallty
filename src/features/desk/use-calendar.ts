import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { endOfDay } from "date-fns";

import { supabase } from "@/integrations/supabase/client";
import { colorAt, type Span } from "@/features/desk/calendar-layout";
import { dayKey } from "@/features/desk/desk-date";
import { useBookingContacts, useManagedBookings } from "@/features/desk/queries/bookings";
import { useManagedBusinesses } from "@/features/desk/queries/businesses";
import { useManagedStaff, useMyPlaces, useStaffSchedules } from "@/features/desk/queries/staff";
import { useBookingItem } from "@/features/desk/use-booking-item";

export type CalendarPerson = {
  id: string;
  businessId: string;
  name: string;
  photo: string | null;
  color: string;
};

/** The appointments of some days, and the people they are with. */
export function useCalendar(days: Date[]) {
  const { isStaffOnly, places } = useMyPlaces();
  const businesses = useManagedBusinesses();
  const ids = useMemo(() => (businesses.data ?? []).map((b) => b.id), [businesses.data]);
  const from = days[0].toISOString();
  const to = endOfDay(days[days.length - 1]).toISOString();
  const bookings = useManagedBookings(ids, from, to);
  const contacts = useBookingContacts(ids, from, to).data;
  const team = useManagedStaff(ids);
  const toItem = useBookingItem(ids);

  const items = (bookings.data ?? [])
    .filter((b) => ["pending", "confirmed", "completed"].includes(b.status))
    .map((b) => toItem(b, contacts));
  // Someone who left can still have appointments: they stay while they have any.
  const people = (team.data ?? [])
    .map((s, i): CalendarPerson & { shown: boolean } => ({
      id: s.id,
      businessId: s.business_id,
      // For a professional it is always themself: the salon is what tells two columns apart.
      name: isStaffOnly
        ? (places.find((p) => p.id === s.id)?.salon ?? s.full_name)
        : s.full_name.split(" ")[0],
      photo: isStaffOnly ? null : s.avatar_url,
      color: colorAt(i),
      shown: s.is_active || items.some((x) => x.staffId === s.id),
    }))
    .filter((p) => p.shown);

  return {
    items,
    people,
    isError: businesses.isError || bookings.isError || team.isError,
    isReady: bookings.isSuccess && team.isSuccess,
    /** Nobody to show a calendar for. */
    isEmpty: team.isSuccess && people.length === 0,
  };
}

const clock = (v: string) => Number(v.slice(0, 2)) * 60 + Number(v.slice(3, 5));

/** When each person works on these days: days off first, then special hours, then the week.
 *  `null` until it is known. */
export function useWorkingHours(staffIds: string[], days: Date[]) {
  const keys = days.map(dayKey);
  const weekly = useStaffSchedules(staffIds);
  const special = useQuery({
    queryKey: ["admin-staff-day-rules", "grid", staffIds, keys],
    enabled: staffIds.length > 0,
    queryFn: async () => {
      const [off, hours] = await Promise.all([
        supabase
          .from("staff_time_off")
          .select("staff_id, day, starts_at")
          .in("staff_id", staffIds)
          .in("day", keys),
        supabase
          .from("staff_branch_day_hours")
          .select("staff_id, day, starts_at, ends_at")
          .in("staff_id", staffIds)
          .in("day", keys),
      ]);
      if (off.error) throw off.error;
      if (hours.error) throw hours.error;
      return { off: off.data, hours: hours.data };
    },
  });
  return (staffId: string, day: Date): Span[] | null => {
    if (!weekly.data || !special.data) return null;
    const key = dayKey(day);
    const here = (r: { staff_id: string; day: string }) => r.staff_id === staffId && r.day === key;
    if (special.data.off.some((r) => here(r) && !r.starts_at)) return [];
    const own = special.data.hours.filter(here);
    const rows = own.length
      ? own
      : weekly.data.filter((r) => r.staff_id === staffId && r.weekday === day.getDay());
    return rows.map((r) => ({ from: clock(r.starts_at), to: clock(r.ends_at) }));
  };
}
