import { Link } from "@tanstack/react-router";
import {
  CalendarClock,
  CalendarDays,
  CreditCard,
  Info,
  MapPin,
  Phone,
  Receipt,
  Restart,
  Star,
  X,
} from "@/components/icons";
import { VerifiedBadge } from "@/components/shared/verified-badge";
import { Button } from "@/components/ui/button";
import { useOnlineMethods } from "@/features/payments/pay-with";
import { canPayOnline } from "@/features/payments/online-methods";
import { formatMoney, salonClock } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { StatusBanner } from "@/features/booking/components/booking-status";
import { useDateFormat } from "@/hooks/use-date-format";
import {
  type BookingRow,
  PAYMENT_KEY,
  PAYMENT_TONE,
  isTerminalNegative,
  mapsHref,
} from "@/features/booking/my-booking";

const DRAWER_ACTION =
  "flex min-h-11 items-center justify-center gap-1.5 rounded-2xl glass-soft px-3 text-sm font-semibold";

export function BookingDetailDrawer({
  booking,
  open,
  onClose,
  onRequestCancel,
}: {
  booking: BookingRow | null;
  open: boolean;
  onClose: () => void;
  onRequestCancel: (booking: BookingRow) => void;
}) {
  const { lang } = useLocale();
  const { t: tc } = useTranslation("client");
  const formatDate = useDateFormat();
  const { t } = useTranslation("booking");
  const online = useOnlineMethods();
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(next) => !next && onClose()}
      title={tc("booking_details")}
    >
      {booking && (
        <div>
          <StatusBanner status={booking.status} className="rounded-3xl" />

          <div className="space-y-5 pb-4 pt-5">
            <div>
              <h2 className="flex items-center gap-1.5 text-xl font-extrabold">
                {booking.services?.name}
                {booking.businesses?.is_verified && <VerifiedBadge />}
              </h2>
              <p className="mt-0.5 text-sm text-muted-foreground">
                {booking.businesses?.name} · {booking.staff?.full_name}
              </p>
              {booking.reference && (
                <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Receipt className="size-3.5" />
                  {t("customer.reference_label")} #{booking.reference}
                </p>
              )}
            </div>

            <div className="rounded-2xl bg-muted/60 p-4">
              <p className="flex items-center gap-2 text-sm font-bold">
                <CalendarDays className="size-4 text-foreground" />
                {formatDate(
                  salonClock(booking.starts_at, booking.businesses?.timezone),
                  "EEEE d MMMM · HH:mm",
                )}{" "}
                – {formatDate(salonClock(booking.ends_at, booking.businesses?.timezone), "HH:mm")}
              </p>
              {(booking.businesses?.address || booking.businesses?.area) && (
                <p className="mt-1.5 flex items-start gap-2 text-sm text-muted-foreground">
                  <MapPin className="mt-0.5 size-4 shrink-0" />
                  {[booking.businesses?.address, booking.businesses?.area, booking.businesses?.city]
                    .filter(Boolean)
                    .join(", ")}
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-border/60 p-4">
              <p className="font-semibold">{tc("invoice")}</p>
              <div className="mt-3 space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">{booking.services?.name}</span>
                  <span className="font-semibold">
                    {formatMoney(
                      booking.original_price ?? booking.total_price,
                      booking.businesses?.currency ?? undefined,
                      lang,
                    )}
                  </span>
                </div>
                {booking.discount_amount > 0 && (
                  <div className="flex items-center justify-between text-foreground">
                    <span>{tc("discount")}</span>
                    <span className="font-semibold">
                      -
                      {formatMoney(
                        booking.discount_amount,
                        booking.businesses?.currency ?? undefined,
                        lang,
                      )}
                    </span>
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-border/60 pt-2 text-base font-extrabold">
                  <span>{tc("total")}</span>
                  <span>
                    {formatMoney(
                      booking.total_price,
                      booking.businesses?.currency ?? undefined,
                      lang,
                    )}
                  </span>
                </div>
                {PAYMENT_KEY[booking.payment_status] && (
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-muted-foreground">{tc("payment")}</span>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-bold ${PAYMENT_TONE[booking.payment_status] ?? "bg-secondary text-foreground"}`}
                    >
                      {tc(PAYMENT_KEY[booking.payment_status])}
                    </span>
                  </div>
                )}
              </div>
            </div>

            {canPayOnline(booking) && Boolean(online.data?.length) && (
              <Button asChild variant="lime" size="lg" className="w-full">
                <Link to="/pay" search={{ booking: booking.id }}>
                  <CreditCard aria-hidden />
                  {tc("pay_online")}
                </Link>
              </Button>
            )}

            {booking.businesses?.phone && (
              <a
                href={`tel:${booking.businesses.phone}`}
                className="press flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary px-4 text-sm font-extrabold text-primary-foreground"
              >
                <Phone className="size-4" />
                {t("customer.call_salon")}
              </a>
            )}

            <div className="grid grid-cols-2 gap-2">
              {mapsHref(booking.businesses) && (
                <a
                  href={mapsHref(booking.businesses)!}
                  target="_blank"
                  rel="noreferrer"
                  className={DRAWER_ACTION}
                >
                  <MapPin className="size-4" />
                  {t("customer.get_directions")}
                </a>
              )}
              <Link
                to="/business/$businessSlug"
                params={{ businessSlug: booking.businesses?.slug ?? "" }}
                className={DRAWER_ACTION}
              >
                <Info className="size-4" />
                {t("customer.business_details")}
              </Link>
              {!isTerminalNegative(booking.status) && booking.status !== "completed" && (
                <>
                  <Link
                    to="/reschedule/$bookingId"
                    params={{ bookingId: booking.id }}
                    className={DRAWER_ACTION}
                  >
                    <CalendarClock className="size-4" />
                    {t("customer.reschedule")}
                  </Link>
                  <button
                    type="button"
                    onClick={() => onRequestCancel(booking)}
                    className={`${DRAWER_ACTION} text-destructive`}
                  >
                    <X className="size-4" />
                    {t("customer.cancel")}
                  </button>
                </>
              )}
              {(booking.status === "completed" || isTerminalNegative(booking.status)) &&
                booking.services && (
                  <Link
                    to="/business/$businessSlug"
                    params={{ businessSlug: booking.businesses?.slug ?? "" }}
                    search={{
                      book: true,
                      service: booking.services.id,
                      staff: booking.staff?.id,
                    }}
                    className={DRAWER_ACTION}
                  >
                    <Restart className="size-4" />
                    {t("customer.book_again")}
                  </Link>
                )}
              {booking.status === "completed" && (
                <Link
                  to="/business/$businessSlug"
                  params={{ businessSlug: booking.businesses?.slug ?? "" }}
                  search={{ tab: "reviews" }}
                  className={DRAWER_ACTION}
                >
                  <Star className="size-4" />
                  {t("customer.leave_review")}
                </Link>
              )}
            </div>
          </div>
        </div>
      )}
    </ResponsiveSheet>
  );
}
