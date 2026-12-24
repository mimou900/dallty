import { Gem, Heart } from "@/components/icons";
import { weekDemand } from "@/features/booking/demand";
import type { DayAvailability } from "@/features/booking/components/availability-calendar";
import { isFavourite } from "@/features/business/favourite";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

/**
 * A small moment when the calendar opens: this salon fills up fast, or its clients love it. Only
 * what its calendar and its reviews say; for the others, nothing at all.
 */
export function DemandNote({
  days,
  rating,
  reviews,
  timezone,
}: {
  days: DayAvailability[];
  rating: number;
  reviews: number;
  timezone: string | null | undefined;
}) {
  const { t } = useTranslation("client");
  const { lang } = useLocale();
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone ?? "Africa/Algiers",
  }).format(new Date());
  const demand = weekDemand(days, today);
  const loved = !demand && isFavourite({ rating, reviews });
  if (!demand && !loved) return null;
  const Icon = loved ? Heart : Gem;

  return (
    <div className="mt-5 flex animate-fade-up items-center gap-4 rounded-3xl border bg-card p-4">
      <span className="grid size-14 shrink-0 place-items-center rounded-2xl bg-pink-soft text-pink-strong">
        <Icon aria-hidden weight={loved ? "fill" : "duotone"} className="demand-icon size-8" />
      </span>
      <p className="min-w-0">
        <span className="block text-lg font-semibold leading-snug">
          {t(loved ? "busy_loved" : "busy_title")}
        </span>
        <span className="mt-0.5 block text-pretty">
          {!demand
            ? t("busy_rating", {
                v1: rating.toLocaleString(lang, { maximumFractionDigits: 1 }),
                v2: reviews,
              })
            : demand.kind === "taken"
              ? t("busy_taken", { v1: demand.percent })
              : t(demand.left === 1 ? "busy_one_day" : "busy_two_days")}
        </span>
      </p>
    </div>
  );
}
