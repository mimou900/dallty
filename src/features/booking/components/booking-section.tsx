import { CalendarDays } from "@/components/icons";
import { PropImage, propForService } from "@/components/shared/prop-image";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { StatusPill } from "@/features/booking/components/booking-status";
import { useDateFormat } from "@/hooks/use-date-format";
import {
  type BookingRow,
  PAYMENT_KEY,
  PAYMENT_TONE,
  isTerminalNegative,
} from "@/features/booking/my-booking";

export function Section({
  title,
  items,
  onUpdate,
  onOpenDetail,
  isManager,
}: {
  title: string | null;
  items: BookingRow[];
  onUpdate: (id: string, status: "confirmed" | "cancelled") => void;
  onOpenDetail: (id: string) => void;
  isManager: boolean;
}) {
  const { lang } = useLocale();
  const { t: tc } = useTranslation("client");
  const formatDate = useDateFormat();
  const { t } = useTranslation("booking");
  if (items.length === 0) return null;
  return (
    <section className={title ? "mt-8" : "mt-6"}>
      {title && <h2 className="text-h3 mb-3">{title}</h2>}
      <div className="space-y-3">
        {items.map((b) => (
          <article
            key={b.id}
            role="button"
            tabIndex={0}
            onClick={() => onOpenDetail(b.id)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") onOpenDetail(b.id);
            }}
            className="cursor-pointer rounded-3xl border border-border/60 bg-card p-5 transition-colors hover:border-border"
          >
            <PropImage
              name={propForService(b.services?.category)}
              className="float-end ms-3 size-18"
            />
            <div className="min-w-0">
              <h3 className="truncate text-base font-extrabold">{b.services?.name}</h3>
              <div className="mt-1.5">
                <StatusPill status={b.status} forStaff={isManager} />
              </div>
              <p className="mt-2 truncate text-sm text-muted-foreground">
                {b.businesses?.name}
                {b.staff?.full_name ? ` · ${b.staff.full_name}` : ""}
              </p>
              {b.reference && (
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {t("customer.reference_label")} #{b.reference}
                </p>
              )}
            </div>
            <p className="mt-3 flex items-center gap-2 text-sm font-semibold">
              <CalendarDays className="size-4 text-foreground" />
              {formatDate(new Date(b.starts_at), "EEE d MMM · HH:mm")} –{" "}
              {formatDate(new Date(b.ends_at), "HH:mm")}
            </p>
            <div className="mt-4 flex items-center justify-between gap-3">
              <div className="flex flex-wrap items-baseline gap-2">
                {b.original_price != null && b.original_price > b.total_price && (
                  <span className="text-sm text-muted-foreground line-through">
                    {formatMoney(b.original_price, b.businesses?.currency ?? undefined, lang)}
                  </span>
                )}
                <span className="text-lg font-extrabold">
                  {formatMoney(b.total_price, b.businesses?.currency ?? undefined, lang)}
                </span>
                {!isTerminalNegative(b.status) && PAYMENT_KEY[b.payment_status] && (
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-bold ${PAYMENT_TONE[b.payment_status] ?? "bg-secondary text-foreground"}`}
                  >
                    {tc(PAYMENT_KEY[b.payment_status])}
                  </span>
                )}
              </div>
              {/* The database only lets the salon confirm; a customer can only cancel. */}
              {isManager && b.status === "pending" && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onUpdate(b.id, "confirmed");
                  }}
                  className="press min-h-11 shrink-0 rounded-2xl bg-primary px-4 text-sm font-bold text-primary-foreground"
                >
                  {tc("confirm")}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
