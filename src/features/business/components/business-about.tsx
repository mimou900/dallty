import {
  Accessibility,
  Baby,
  Car,
  Check,
  ChevronDown,
  Coffee,
  Paw,
  Home,
  Hotel,
  Navigation,
  Play,
  Wifi,
  type Icon as LucideIcon,
} from "@/components/icons";
import { Suspense, type ReactNode } from "react";

import { lazyMap } from "@/lib/lazy-map";
import {
  AddressLine,
  BusinessAbout,
  directionsUrl,
  type BusinessProfile,
} from "@/features/business/components/business-profile-hero";
import { Button } from "@/components/ui/button";
import {
  formatHourLabel,
  todayWeekdayInTimezone,
  type BranchHoursRow,
} from "@/features/business/business-hours";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { AUDIENCE_AMENITIES } from "@/features/business/audience";
import { safeUrl } from "@/features/business/public-profile";
import { picture } from "@/lib/pictures";

const BusinessLocationMap = lazyMap(
  () => import("@/features/business/components/business-location-map"),
);

const AMENITIES: Record<string, { icon: LucideIcon; label: NamespaceKeyMap["client"] }> = {
  wifi: { icon: Wifi, label: "amenity.wifi" },
  parking: { icon: Car, label: "amenity.parking" },
  coffee: { icon: Coffee, label: "amenity.coffee" },
  wheelchair: { icon: Accessibility, label: "amenity.wheelchair" },
  pet_friendly: { icon: Paw, label: "amenity.pet_friendly" },
  home_service: { icon: Home, label: "amenity.home_service" },
  hotel_service: { icon: Hotel, label: "amenity.hotel_service" },
  kids: { icon: Baby, label: "amenity.kids" },
};

export type BusinessDetails = BusinessProfile & {
  languages: string[];
  awards: string[];
  certifications: string[];
  brands: string[];
  cancellation_policy: string | null;
  cancellation_policy_ar: string | null;
  house_rules: string | null;
  house_rules_ar: string | null;
  owner_story: string | null;
  owner_story_ar: string | null;
  faq: unknown;
  video_tour_url: string | null;
};

/** Saturday first, as weeks are read in Algeria. */
const WEEK = [6, 0, 1, 2, 3, 4, 5];

/** 1 January 2023 was a Sunday, so day + n is weekday n in any language. */
function weekdayName(weekday: number, lang: string) {
  return new Intl.DateTimeFormat(lang, { weekday: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(2023, 0, 1 + weekday)),
  );
}

function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="group border-b">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 font-semibold [&::-webkit-details-marker]:hidden">
        {title}
        <ChevronDown
          aria-hidden
          className="size-5 shrink-0 transition-transform group-open:rotate-180"
        />
      </summary>
      <div className="max-w-2xl whitespace-pre-line pb-5 text-muted-foreground">{children}</div>
    </details>
  );
}

/** Where, when, and the small print. What most people need is open; the rest
 *  is one tap away, and only shown when the salon filled it in. */
export function BusinessInfo({
  business,
  hours,
  branchLat,
  branchLng,
}: {
  business: BusinessDetails;
  hours: BranchHoursRow[] | undefined;
  branchLat: number | null | undefined;
  branchLng: number | null | undefined;
}) {
  const { t: tc } = useTranslation("client");
  const { lang } = useLocale();
  const ar = lang === "ar";
  const today = todayWeekdayInTimezone(business.timezone);
  // Women, men or both is already said at the top, beside the name.
  const amenities = (business.amenities ?? []).filter((a) => !AUDIENCE_AMENITIES.includes(a));
  const video = safeUrl(business.video_tour_url);
  const faq = Array.isArray(business.faq)
    ? (business.faq as { q?: string; a?: string }[]).filter((f) => f.q && f.a)
    : [];
  const folds = [
    {
      title: tc("cancellation_policy"),
      body: (ar && business.cancellation_policy_ar) || business.cancellation_policy,
    },
    { title: tc("house_rules"), body: (ar && business.house_rules_ar) || business.house_rules },
    { title: tc("owners_story"), body: (ar && business.owner_story_ar) || business.owner_story },
    { title: tc("languages_spoken"), body: business.languages?.join(", ") },
    { title: tc("certifications"), body: business.certifications?.join("\n") },
    { title: tc("awards"), body: business.awards?.join("\n") },
    { title: tc("products_used"), body: business.brands?.join(", ") },
    ...faq.map((f) => ({ title: f.q!, body: f.a })),
  ].filter((f) => f.body);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-4 rounded-3xl border bg-card p-5">
          <h3 className="text-h3">{tc("location")}</h3>
          {branchLat != null && branchLng != null && (
            <Suspense fallback={<div className="h-56 rounded-3xl bg-secondary" />}>
              <BusinessLocationMap
                lat={branchLat}
                lng={branchLng}
                name={business.name}
                image={
                  picture(business.logo_url ?? business.cover_url ?? business.image_url ?? "") ||
                  null
                }
              />
            </Suspense>
          )}
          <AddressLine business={business} />
          <Button asChild variant="outline" className="mt-auto">
            <a
              href={directionsUrl(
                business,
                branchLat != null && branchLng != null ? { lat: branchLat, lng: branchLng } : null,
              )}
              target="_blank"
              rel="noreferrer noopener"
            >
              <Navigation />
              {tc("get_directions")}
            </a>
          </Button>
        </div>

        {hours && hours.length > 0 && (
          <div className="rounded-3xl border bg-card p-5">
            <h3 className="text-h3">{tc("opening_hours")}</h3>
            <ul className="mt-3">
              {WEEK.map((weekday) => {
                const row = hours.find((h) => h.weekday === weekday);
                const isToday = weekday === today;
                return (
                  <li
                    key={weekday}
                    className={`flex min-h-10 items-center justify-between gap-3 rounded-xl px-3 ${
                      isToday ? "bg-secondary font-semibold" : ""
                    }`}
                  >
                    <span className="first-letter:uppercase">{weekdayName(weekday, lang)}</span>
                    <span className={row ? "tabular-nums" : "text-muted-foreground"} dir="auto">
                      {row
                        ? `${formatHourLabel(row.opens_at)} – ${formatHourLabel(row.closes_at)}`
                        : tc("closed")}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>

      <BusinessAbout business={business} />

      {amenities.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {amenities.map((key) => {
            const known = AMENITIES[key];
            const Icon = known?.icon ?? Check;
            return (
              <li
                key={key}
                className="inline-flex min-h-10 items-center gap-2 rounded-full bg-secondary px-4"
              >
                <Icon aria-hidden className="size-4.5" />
                {known ? tc(known.label) : key.replace(/_/g, " ")}
              </li>
            );
          })}
        </ul>
      )}

      {video && (
        <Button asChild variant="outline">
          <a href={video} target="_blank" rel="noreferrer noopener">
            <Play />
            {tc("video_tour")}
          </a>
        </Button>
      )}

      {folds.length > 0 && (
        <div className="border-t">
          {folds.map((f) => (
            <Fold key={f.title} title={f.title}>
              {f.body}
            </Fold>
          ))}
        </div>
      )}
    </div>
  );
}
