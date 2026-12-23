import { Link } from "@tanstack/react-router";
import { MapPin, Phone } from "@/components/icons";
import { PropImage, propForService } from "@/components/shared/prop-image";
import { useTranslation } from "@/lib/i18n/hooks";
import { StatusBanner } from "@/features/booking/components/booking-status";
import { useDateFormat } from "@/hooks/use-date-format";
import { type BookingRow, isTerminalNegative, mapsHref } from "@/features/booking/my-booking";

/** The one, non-duplicated hero card (brief §7/§8/§12). Call/Directions are
 *  the two prominent actions; Reschedule/Cancel drop to small text-style
 *  secondary links below them (brief §9) — not four equal buttons. */
export function NextAppointmentCard({
  isManager,
  booking,
  onRequestCancel,
  onOpenDetail,
}: {
  isManager: boolean;
  booking: BookingRow;
  onRequestCancel: (booking: BookingRow) => void;
  onOpenDetail: (id: string) => void;
}) {
  const formatDate = useDateFormat();
  const { t } = useTranslation("booking");
  const directionsHref = mapsHref(booking.businesses);
  const phone = booking.businesses?.phone;
  const showSecondaryActions = !isTerminalNegative(booking.status);

  return (
    <section className="mt-4 overflow-hidden rounded-3xl bg-pink-soft">
      {!isManager && <StatusBanner status={booking.status} />}
      <button
        type="button"
        onClick={() => onOpenDetail(booking.id)}
        className="relative block w-full p-5 pb-0 text-start"
      >
        <PropImage
          name={propForService(booking.services?.category)}
          eager
          className="float-end -me-1 ms-2 size-28 sm:size-32"
        />
        <span className="block font-semibold">{t("customer.next_appointment")}</span>
        <span className="mt-1 block text-h2 first-letter:uppercase">
          {formatDate(new Date(booking.starts_at), "EEEE d MMMM")}
        </span>
        <span className="block text-h2 tabular-nums">
          {formatDate(new Date(booking.starts_at), "HH:mm")}
        </span>
        <span className="mt-3 block text-lg font-semibold">{booking.services?.name}</span>
        <span className="block">
          {booking.businesses?.name}
          {booking.staff?.full_name ? ` · ${booking.staff.full_name}` : ""}
        </span>
      </button>

      <div className="p-5 pt-4">
        {(phone || directionsHref) && (
          <div className={`grid gap-2 ${phone && directionsHref ? "grid-cols-2" : "grid-cols-1"}`}>
            {phone && (
              <a
                href={`tel:${phone}`}
                className="press flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-primary px-4 text-sm font-bold text-primary-foreground"
              >
                <Phone className="size-4" />
                {t("customer.call_salon")}
              </a>
            )}
            {directionsHref && (
              <a
                href={directionsHref}
                target="_blank"
                rel="noreferrer"
                className="press flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-card px-4 text-sm font-bold"
              >
                <MapPin className="size-4" />
                {t("customer.get_directions")}
              </a>
            )}
          </div>
        )}

        {showSecondaryActions && (
          <div className="mt-2 flex items-center gap-6 font-semibold">
            <Link
              to="/reschedule/$bookingId"
              params={{ bookingId: booking.id }}
              className="inline-flex min-h-11 items-center underline underline-offset-4"
            >
              {t("customer.reschedule")}
            </Link>
            <button
              type="button"
              onClick={() => onRequestCancel(booking)}
              className="inline-flex min-h-11 items-center underline underline-offset-4"
            >
              {t("customer.cancel")}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
