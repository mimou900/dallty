import { formatMoney } from "@/lib/countries";
import { useTranslation } from "@/lib/i18n/hooks";
import { useLocale } from "@/lib/i18n";
import type { BookingFlow } from "@/features/booking/use-booking-flow";

export function ServiceStep({ flow }: { flow: BookingFlow }) {
  const { t: tc } = useTranslation("client");
  const { lang } = useLocale();
  const {
    chosenPro,
    bookableServices,
    serviceInfo,
    availabilityQuery,
    serviceId,
    selectService,
    currency,
    notJoined,
  } = flow;

  return (
    <section className="mt-7 animate-fade-up">
      <h2 className="text-h2">{tc("choose_your_service")}</h2>
      {chosenPro && (
        <p className="mt-1 font-semibold">{tc("with_2", { v1: chosenPro.full_name })}</p>
      )}
      <p className="mt-1 text-sm text-muted-foreground">{tc("pick_one_service_well_show_the")}</p>
      <div className="mt-4 grid gap-3">
        {bookableServices.map((s) => {
          const info = serviceInfo(s.id);
          const loadingAvailability = availabilityQuery.isLoading;
          const bookable = notJoined || loadingAvailability || info.openSlots > 0;
          const reason =
            info.specialists === 0
              ? tc("service_unavailable")
              : info.withHours === 0
                ? tc("no_hours_yet")
                : tc("all_taken");
          const selected = serviceId === s.id;
          return (
            <button
              key={s.id}
              type="button"
              disabled={!bookable}
              onClick={() => selectService(s.id)}
              aria-pressed={selected}
              className={`press flex items-center justify-between gap-4 rounded-3xl p-5 text-start transition-colors ${
                selected ? "bg-primary text-primary-foreground" : "glass"
              } ${bookable ? "" : "cursor-not-allowed opacity-60"}`}
            >
              <span className="min-w-0">
                <span className="block text-base font-bold">{s.name}</span>
                {!notJoined && (
                  <span
                    className={`block text-sm ${selected ? "opacity-80" : "text-muted-foreground"}`}
                  >
                    {tc("min", {
                      v1: s.duration_minutes,
                      v2:
                        bookable && !loadingAvailability
                          ? ` · ${tc("times_open", { v1: info.openSlots })}`
                          : "",
                    })}
                  </span>
                )}
                {s.description ? (
                  <span
                    className={`mt-1 block line-clamp-2 text-xs ${selected ? "opacity-80" : "text-muted-foreground"}`}
                  >
                    {s.description}
                  </span>
                ) : null}
                {!bookable && (
                  <span className="mt-1 inline-block rounded-xl bg-gold/20 px-2 py-0.5 text-xs font-bold">
                    {reason}
                  </span>
                )}
              </span>
              <span className="shrink-0 text-lg font-extrabold">
                {Number(s.price) === 0 ? (
                  <span className="text-sm font-semibold">{tc("price_on_request")}</span>
                ) : (
                  formatMoney(s.discount_price ?? s.price, currency, lang)
                )}
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
