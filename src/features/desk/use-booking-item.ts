import type { ClientTag } from "@/features/desk/client-book";
import { useManagedStaff, useMyPlaces } from "@/features/desk/queries/staff";
import { useManagedServices } from "@/features/desk/queries/services";
import { useBookingContacts, useManagedBookings } from "@/features/desk/queries/bookings";
import { useTranslation } from "@/lib/i18n/hooks";

type Row = NonNullable<ReturnType<typeof useManagedBookings>["data"]>[number];

type Contacts = ReturnType<typeof useBookingContacts>["data"];

export type BookingItem = {
  id: string;
  businessId: string;
  startsAt: string;
  endsAt: string;
  status: string;
  paid: string;
  price: number;
  note: string | null;
  client: string;
  phone: string | null;
  /** New, regular, often absent. Empty until the clients are known. */
  tags: ClientTag[];
  service: string;
  serviceId: string;
  category: string | null;
  staffId: string;
  /** Who does it, when the salon has several people. For a professional with several salons,
   *  which salon it is. */
  staff: string | null;
};

/** Turns stored bookings into what the salon reads: names, not numbers. */
export function useBookingItem(businessIds: string[]) {
  const { t } = useTranslation("desk");
  const { isStaffOnly, places } = useMyPlaces();
  const services = useManagedServices(businessIds).data;
  const team = useManagedStaff(businessIds).data;
  return (b: Row, contacts: Contacts): BookingItem => ({
    id: b.id,
    businessId: b.business_id,
    startsAt: b.starts_at,
    endsAt: b.ends_at,
    status: b.status,
    paid: b.payment_status ?? "unpaid",
    price: Number(b.total_price ?? 0),
    note: b.notes,
    client: contacts?.[b.id]?.name || t("client"),
    phone: contacts?.[b.id]?.phone ?? null,
    tags: contacts?.[b.id]?.tags ?? [],
    service: services?.find((s) => s.id === b.service_id)?.name ?? "",
    serviceId: b.service_id,
    category: services?.find((s) => s.id === b.service_id)?.category ?? null,
    staffId: b.staff_id,
    staff: isStaffOnly
      ? places.length > 1
        ? (places.find((p) => p.id === b.staff_id)?.salon ?? null)
        : null
      : (team?.length ?? 0) > 1
        ? (team?.find((s) => s.id === b.staff_id)?.full_name ?? null)
        : null,
  });
}
