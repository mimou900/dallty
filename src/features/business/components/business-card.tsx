import type { ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Heart, MapPin, Star } from "@/components/icons";

import { VerifiedBadge } from "@/components/shared/verified-badge";
import type { Lang } from "@/lib/dallty-content";
import type { LiveBusiness } from "@/features/business/use-live-businesses";
import { useCatalogLabels } from "@/features/business/catalog-labels";
import { useTranslation } from "@/lib/i18n/hooks";
import { isFavourite } from "@/features/business/favourite";
import { FavoriteButton } from "@/features/business/components/favorite-button";
import { ResultGallery, type GalleryImage } from "@/features/search/components/result-gallery";
import { Skeleton } from "@/components/shared/skeleton";

export type TravelInfo = {
  km: number | null;
  drivingMinutes: number | null;
  walkingMinutes: number | null;
};

/** Rating, or "New" while nobody has reviewed yet. Never a made-up 0.0. */
export function Rating({
  rating,
  reviews,
  lang,
  className = "",
}: {
  rating: number;
  reviews: number;
  lang: Lang;
  className?: string;
}) {
  const { t } = useTranslation("marketplace");
  if (reviews === 0) return <span className={`font-semibold ${className}`}>{t("badge_new")}</span>;
  const value = new Intl.NumberFormat(lang, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(rating);
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <Star weight="fill" className="size-4 shrink-0 text-gold" />
      <span className="font-semibold">{value}</span>
      <span className="text-muted-foreground">
        ({reviews}
        <span className="sr-only"> {t("reviews_label")}</span>)
      </span>
    </span>
  );
}

/**
 * The one salon card, on the homepage and in results. The whole card opens the
 * salon; saving is the only other action. Prices and booking live on the salon
 * page, where they are exact.
 */
export function BusinessCard({
  business,
  lang,
  images,
  offer,
  travel,
  priority,
  highlighted,
  nearest,
}: {
  business: LiveBusiness;
  lang: Lang;
  /** The salon's photos; undefined while they load. */
  images: GalleryImage[] | undefined;
  offer?: boolean;
  travel?: TravelInfo;
  /** First card above the fold: it is the page's largest image. */
  priority?: boolean;
  /** Its pin is selected on the map. */
  highlighted?: boolean;
  /** Of all the salons shown, the closest to the visitor. */
  nearest?: boolean;
}) {
  const { shopType } = useCatalogLabels();
  const { t } = useTranslation("marketplace");
  const navigate = useNavigate();
  const s = business[lang === "ar" ? "ar" : "en"];
  const km = travel?.km ?? null;
  // No photo at all: the object of its service. Not while loading, or it would flash first.
  const gallery = images?.length === 0 ? [{ id: business.id, url: business.image }] : images;

  return (
    <article className="group relative">
      <div
        className={`relative overflow-hidden rounded-3xl bg-muted ${
          highlighted ? "ring-3 ring-primary ring-offset-2 ring-offset-background" : ""
        }`}
      >
        <ResultGallery
          images={gallery ?? []}
          alt=""
          aspectClassName="aspect-[4/3]"
          priority={priority}
          onImageClick={() =>
            void navigate({
              to: "/business/$businessSlug",
              params: { businessSlug: business.slug },
            })
          }
        />
        <span className="pointer-events-none absolute start-3 top-3 flex flex-wrap items-center gap-1.5 pe-12">
          {isFavourite(business) ? (
            <Tag>
              <Heart weight="fill" className="size-4 text-pink-strong" />
              {t("tag_favourite")}
            </Tag>
          ) : (
            nearest && (
              <Tag>
                <MapPin className="size-4" />
                {t("tag_nearest")}
              </Tag>
            )
          )}
          {offer && (
            <span className="rounded-full bg-lime px-2.5 py-1 text-sm font-semibold leading-5 text-lime-foreground">
              {t("badge_offer")}
            </span>
          )}
        </span>
        <FavoriteButton
          kind="business"
          targetId={business.id}
          label={s.name}
          className="absolute end-2 top-2"
        />
      </div>

      <Link
        to="/business/$businessSlug"
        params={{ businessSlug: business.slug }}
        className="mt-3 block rounded-lg"
      >
        <span className="flex items-start justify-between gap-3">
          <h3 className="min-w-0 font-sans text-base font-semibold leading-snug group-hover:underline">
            <span className="line-clamp-2">
              {s.name}
              {business.verified && <VerifiedBadge className="ms-1 align-[-3px]" />}
            </span>
          </h3>
          <Rating
            rating={business.rating}
            reviews={business.reviews}
            lang={lang}
            className="shrink-0 text-sm leading-6"
          />
        </span>
        <span className="mt-0.5 block truncate text-muted-foreground">
          {[business.category && shopType(business.category), s.area].filter(Boolean).join(" · ")}
        </span>
        {(km != null || business.open) && (
          <span className="mt-0.5 block text-sm">
            {business.open && <span className="font-semibold text-foreground">{t("open")}</span>}
            {business.open && km != null && " · "}
            {km != null && (
              <span className="text-muted-foreground">
                {km.toFixed(1)} {t("km")}
              </span>
            )}
          </span>
        )}
      </Link>
    </article>
  );
}

function Tag({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-1 text-sm font-semibold leading-5 shadow-soft">
      {children}
    </span>
  );
}

export function BusinessCardSkeleton() {
  return (
    <div aria-hidden>
      <Skeleton variant="image" className="aspect-[4/3] h-auto w-full rounded-3xl" />
      <Skeleton variant="text" className="mt-4 h-4 w-3/5" />
      <Skeleton variant="text" className="mt-2.5 w-2/5" />
    </div>
  );
}
