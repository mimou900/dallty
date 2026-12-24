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
    // Three parts, so the buttons are on the screen whatever its size: only the middle scrolls.
    <div className="fixed inset-0 z-[100] flex h-dvh flex-col bg-background">
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex min-h-full max-w-md flex-col justify-center px-4 py-4">
          <PropImage
            name={confirmed ? confirmedProp : "no-alerts"}
            eager
            className="mx-auto size-[clamp(5.5rem,24dvh,15rem)] [mask-image:linear-gradient(to_right,transparent,#000_10%)]"
          />
          <h1 ref={title} tabIndex={-1} className="mt-2 text-center text-h1 outline-none">
            {t(confirmed ? "done.confirmed_title" : "done.request_title")}
          </h1>

          <div className="mt-4 overflow-hidden rounded-3xl border bg-card">
            <StatusBanner status={status} />
            <ul className="space-y-2 p-4">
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
            <p className="border-t px-4 py-2.5 text-sm text-muted-foreground">
              {t("customer.reference_label")} {reference}
            </p>
          </div>
        </div>
      </div>

      <div className="shrink-0 border-t bg-background px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
        <div className="mx-auto grid max-w-md gap-1">
          <Button asChild variant="lime" size="lg" className="w-full">
            <Link to="/bookings" search={{ open: bookingId }}>
              {t("done.see_booking")}
            </Link>
          </Button>
          <Button asChild variant="ghost" className="w-full">
            <Link to="/">{tc("back_to_home")}</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
