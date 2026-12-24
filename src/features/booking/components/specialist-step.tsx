import { Star, Users } from "@/components/icons";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { VerifiedBadge } from "@/components/shared/verified-badge";
import { useTranslation } from "@/lib/i18n/hooks";
import { useDateFormat } from "@/hooks/use-date-format";
import { ANY_SPECIALIST, isSalonCalendar } from "@/features/booking/any-specialist";
import type { BookingFlow } from "@/features/booking/use-booking-flow";

export function SpecialistStep({ flow }: { flow: BookingFlow }) {
  const { t: tc } = useTranslation("client");
  const formatDate = useDateFormat();
  const { lang } = useLocale();
  const {
    service,
    eligibleStaff,
    setStep,
    pairInfo,
    serviceId,
    availabilityQuery,
    staffId,
    staffRatings,
    nextAvailableByStaff,
    selectStaff,
    business,
    notJoined,
    currency,
  } = flow;

  const people = eligibleStaff.filter((m) => !isSalonCalendar(m, business?.name ?? ""));

  // Shown only when it depends on who you choose.
  const listPrice = Number(service?.discount_price ?? service?.price ?? 0);
  const priceWith = (m: (typeof people)[number]) => m.own_prices[serviceId ?? ""] ?? listPrice;
  const pricesDiffer = !notJoined && new Set(people.map(priceWith)).size > 1;

  return (
    <section className="mt-7 animate-fade-up">
      <h2 className="text-h2">{tc("choose_your_specialist")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {service ? tc("specialists_who_perform", { v1: service.name }) : tc("pick_a_service_first")}
      </p>

      {eligibleStaff.length === 0 && !notJoined ? (
        <div className="mt-5 space-y-4 rounded-3xl glass p-6 text-center">
          <p className="text-sm text-muted-foreground">
            {tc("no_specialists_are_currently_available_for")}
          </p>
          <button
            type="button"
            onClick={() => setStep(0)}
            className="press min-h-12 rounded-2xl bg-primary px-6 text-sm font-bold text-primary-foreground"
          >
            {tc("choose_another_service")}
          </button>
        </div>
      ) : (
        <>
          {eligibleStaff.length === 1 && people.length === 1 && (
            <p className="mt-3 rounded-2xl bg-primary-surface px-4 py-2.5 text-sm font-semibold text-foreground">
              {tc("is_the_only_specialist_for_this", { v1: eligibleStaff[0].full_name })}
            </p>
          )}
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => selectStaff(ANY_SPECIALIST)}
              aria-pressed={staffId === ANY_SPECIALIST}
              className={`press flex items-center gap-3 rounded-3xl p-4 text-start transition-colors sm:col-span-2 ${
                staffId === ANY_SPECIALIST ? "bg-primary text-primary-foreground" : "glass"
              }`}
            >
              <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-secondary text-secondary-foreground">
                <Users className="size-6" />
              </span>
              <span className="min-w-0">
                <span className="block text-base font-bold">{tc("any_professional")}</span>
                <span
                  className={`block text-sm ${
                    staffId === ANY_SPECIALIST ? "opacity-80" : "text-muted-foreground"
                  }`}
                >
                  {tc("any_professional_sub")}
                </span>
              </span>
            </button>
            {people.map((m) => {
              const info = pairInfo(m.id, serviceId);
              const open = Number(info?.open_slots ?? 0);
              const free = notJoined || availabilityQuery.isLoading || open > 0;
              const chip = availabilityQuery.isLoading
                ? tc("checking")
                : open > 0
                  ? tc("times_open", { v1: open })
                  : info?.has_schedule
                    ? tc("all_taken")
                    : tc("no_hours_yet");
              const selected = staffId === m.id;
              const rating = staffRatings.get(m.id);
              const nextDay = nextAvailableByStaff.get(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  disabled={!free}
                  onClick={() => selectStaff(m.id)}
                  aria-pressed={selected}
                  className={`press flex items-start gap-3 rounded-3xl p-4 text-start transition-colors ${
                    selected ? "bg-primary text-primary-foreground" : "glass"
                  } ${free ? "" : "cursor-not-allowed opacity-60"}`}
                >
                  {m.avatar_url ? (
                    <img
                      src={m.avatar_url}
                      alt={m.full_name}
                      width={56}
                      height={56}
                      loading="lazy"
                      className="size-14 shrink-0 rounded-2xl object-cover"
                    />
                  ) : (
                    <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-secondary text-lg font-extrabold text-secondary-foreground">
                      {m.full_name.slice(0, 1)}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-1 text-base font-bold">
                      <span className="truncate">{m.full_name}</span>
                      {m.is_verified && <VerifiedBadge />}
                    </span>
                    <span
                      className={`block truncate text-sm ${selected ? "opacity-80" : "text-muted-foreground"}`}
                    >
                      {m.title}
                    </span>
                    {pricesDiffer && priceWith(m) > 0 && (
                      <span className="block font-bold">
                        {formatMoney(priceWith(m), currency, lang)}
                      </span>
                    )}
                    <span className="mt-1 flex flex-wrap items-center gap-2">
                      {rating ? (
                        <span className="flex items-center gap-1 text-xs font-bold">
                          <Star weight="fill" className="size-3.5 text-gold" />
                          {rating.avg.toFixed(1)} ({rating.count})
                        </span>
                      ) : null}
                      {!notJoined && (
                        <span
                          className={`inline-block rounded-xl px-2 py-0.5 text-xs font-bold ${
                            selected
                              ? "bg-primary-foreground/20 text-primary-foreground"
                              : open > 0
                                ? "bg-primary-surface text-foreground"
                                : "bg-gold/20 text-foreground"
                          }`}
                        >
                          {chip}
                        </span>
                      )}
                    </span>
                    {nextDay ? (
                      <span
                        className={`mt-1 block text-xs font-semibold ${selected ? "opacity-80" : "text-muted-foreground"}`}
                      >
                        {tc("next_available", {
                          v1: formatDate(new Date(`${nextDay}T00:00:00`), "EEE d MMM"),
                        })}
                      </span>
                    ) : null}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
