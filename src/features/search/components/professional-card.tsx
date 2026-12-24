import { Link } from "@tanstack/react-router";
import { MapPin, Star, User } from "@/components/icons";

import type { Lang } from "@/lib/dallty-content";
import type { Audience } from "@/features/business/audience";
import { AudienceBadge } from "@/features/business/components/audience-badge";
import { useTranslation } from "@/lib/i18n/hooks";
import { proParam } from "@/features/business/public-profile";
import { formatMoney } from "@/lib/countries";

export type ProfessionalResult = {
  id: string;
  businessId: string;
  businessSlug: string;
  fullName: string;
  fullNameAr: string | null;
  title: string | null;
  titleAr: string | null;
  avatarUrl: string | null;
  businessName: string;
  businessNameAr: string | null;
  city: string | null;
  area: string | null;
  areaAr: string | null;
  latitude: number | null;
  longitude: number | null;
  rating: number | null;
  reviewCount: number | null;
  countryCode: string;
  businessType: string | null;
  audience: Audience | null;
  topServices: { name: string; price: number; durationMinutes?: number | null }[];
  startingPrice: number | null;
};

/**
 * A professional in the search results; opens their own page. The rating is
 * the salon's real one, not a made-up personal number.
 */
export function ProfessionalCard({
  professional,
  lang,
  distanceKm,
  currency,
}: {
  professional: ProfessionalResult;
  lang: Lang;
  distanceKm?: number | null;
  currency: string;
}) {
  const { t } = useTranslation("marketplace");
  const name =
    lang === "ar" && professional.fullNameAr ? professional.fullNameAr : professional.fullName;
  const title = lang === "ar" && professional.titleAr ? professional.titleAr : professional.title;
  const area = lang === "ar" && professional.areaAr ? professional.areaAr : professional.area;

  return (
    <Link
      to="/pro/$proId"
      params={{ proId: proParam(professional.fullName, professional.id) }}
      className="group block overflow-hidden rounded-3xl border bg-card p-4 transition-colors hover:border-primary/50"
    >
      <div className="flex items-start gap-3">
        <span className="relative shrink-0">
          <span className="grid size-16 place-items-center overflow-hidden rounded-full bg-muted">
            {professional.avatarUrl ? (
              <img
                src={professional.avatarUrl}
                alt=""
                loading="lazy"
                className="size-full object-cover"
              />
            ) : (
              <span className="grid size-full place-items-center text-2xl font-semibold">
                {name.charAt(0).toUpperCase() || <User className="size-6" />}
              </span>
            )}
          </span>
          {professional.rating != null && (
            <span className="absolute -bottom-1 start-1/2 flex -translate-x-1/2 items-center gap-0.5 rounded-full border border-border/60 bg-card px-1.5 py-0.5 text-xs font-bold shadow-soft">
              <Star weight="fill" className="size-2.5 shrink-0 text-gold" />
              {professional.rating.toFixed(1)}
            </span>
          )}
        </span>
        <div className="min-w-0 flex-1 pt-0.5">
          <h2 className="truncate text-base font-bold">{name}</h2>
          {title && <p className="truncate text-sm text-muted-foreground">{title}</p>}
          <p className="mt-1 flex min-w-0 items-center gap-1 text-sm text-muted-foreground">
            {distanceKm != null && (
              <span className="shrink-0">
                {distanceKm.toFixed(1)} {t("km")} ·
              </span>
            )}
            <MapPin className="size-3 shrink-0" />
            <span className="truncate">{area}</span>
          </p>
          <AudienceBadge audience={professional.audience} className="mt-1.5" />
        </div>
      </div>

      {professional.topServices.length > 0 && (
        <div className="mt-3 divide-y border-t">
          {professional.topServices.map((service) => (
            <div key={service.name} className="flex items-center justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-foreground">{service.name}</p>
                {service.durationMinutes != null && (
                  <p className="text-xs text-muted-foreground">
                    {service.durationMinutes >= 60
                      ? `${Math.floor(service.durationMinutes / 60)}h`
                      : `${service.durationMinutes}${t("min_short")}`}
                  </p>
                )}
              </div>
              <span className="shrink-0 text-sm font-semibold text-foreground">
                {service.price === professional.startingPrice ? `${t("starting_from")} ` : ""}
                {formatMoney(service.price, currency, lang)}
              </span>
            </div>
          ))}
        </div>
      )}
    </Link>
  );
}
