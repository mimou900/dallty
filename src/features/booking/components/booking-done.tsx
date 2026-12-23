import { useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import { CalendarDays, MapPin, Scissors, Wallet } from "@/components/icons";

import { StatusBanner } from "@/features/booking/components/booking-status";
import { PropImage, type PropName } from "@/components/shared/prop-image";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/i18n/hooks";

/** Last screen of a booking. Says whether it is settled or still waiting for
 *  the salon, and stays until the customer moves on. */
export function BookingDone({
  bookingId,
  status,
  reference,
  service,
  when,
  place,
  price,
  confirmedProp,
}: {
  bookingId: string;
  status: string;
  reference: string;
  service: string;
  when: string;
  place: string;
  price: string;
  confirmedProp: PropName;
}) {
  const { t } = useTranslation("booking");
  const { t: tc } = useTranslation("client");
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => title.current?.focus(), []);
  const confirmed = status === "confirmed";

  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto bg-background">
      <div className="mx-auto flex min-h-full max-w-md flex-col justify-center px-4 py-8">
        <PropImage
          name={confirmed ? confirmedProp : "no-alerts"}
          eager
          className="mx-auto size-52 [mask-image:linear-gradient(to_right,transparent,#000_10%)] sm:size-60"
        />
        <h1 ref={title} tabIndex={-1} className="mt-4 text-center text-h1 outline-none">
          {t(confirmed ? "done.confirmed_title" : "done.request_title")}
        </h1>

        <div className="mt-6 overflow-hidden rounded-3xl border bg-card">
          <StatusBanner status={status} />
          <ul className="space-y-3 p-5">
            <li className="flex gap-3 text-lg font-semibold">
              <CalendarDays aria-hidden className="mt-1 size-5 shrink-0" />
              <span className="first-letter:uppercase">{when}</span>
            </li>
            <li className="flex gap-3">
              <Scissors aria-hidden className="mt-0.5 size-5 shrink-0" />
              {service}
            </li>
            <li className="flex gap-3">
              <MapPin aria-hidden className="mt-0.5 size-5 shrink-0" />
              {place}
            </li>
            <li className="flex gap-3">
              <Wallet aria-hidden className="mt-0.5 size-5 shrink-0" />
              {price}
            </li>
          </ul>
          <p className="border-t px-5 py-3 text-sm text-muted-foreground">
            {t("customer.reference_label")} {reference}
          </p>
        </div>

        <Button asChild variant="lime" size="lg" className="mt-6 w-full">
          <Link to="/bookings" search={{ open: bookingId }}>
            {t("done.see_booking")}
          </Link>
        </Button>
        <Button asChild variant="ghost" size="lg" className="mt-2 w-full">
          <Link to="/">{tc("back_to_home")}</Link>
        </Button>
      </div>
    </div>
  );
}
