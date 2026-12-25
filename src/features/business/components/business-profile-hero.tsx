import { useState } from "react";
import { haversineKm } from "@/features/search/distance";
import { useUserLocation, type Coords } from "@/features/search/use-user-location";
import { Clock, Globe, Images, MapPin } from "@/components/icons";

import { FacebookLogo, InstagramLogo, TikTokLogo } from "@/components/shared/brand-icons";
import { VerifiedBadge } from "@/components/shared/verified-badge";
import { PhotoViewer } from "@/features/business/components/photo-viewer";
import { ProfileAvatar, RatingLine } from "@/features/business/components/profile-kit";
import { Button } from "@/components/ui/button";
import { audienceOf } from "@/features/business/audience";
import { AudienceBadge } from "@/features/business/components/audience-badge";
import { useBusinessGallery, type ProfilePhoto } from "@/features/business/use-business-gallery";
import { businessCategoryLabel } from "@/features/business/business-category-label";
import {
  formatHourLabel,
  todayOpenStatus,
  todayWeekdayInTimezone,
  type BranchHoursRow,
} from "@/features/business/business-hours";
import { coverFor, isCover, stockSources } from "@/features/business/stock-photo";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { safeUrl } from "@/features/business/public-profile";
import type { Category } from "@/lib/reference-data";

export type BusinessProfile = {
  id: string;
  slug: string;
  name: string;
  name_ar: string | null;
  description: string | null;
  description_ar: string | null;
  area: string;
  area_ar: string | null;
  city: string;
  country: string | null;
  address: string | null;
  maps_url: string | null;
  image_url: string | null;
  cover_url: string | null;
  logo_url: string | null;
  rating: number | string;
  review_count: number;
  categories: string[] | null;
  is_verified: boolean;
  business_type: string | null;
  amenities: string[];
  timezone: string | null;
  booking_confirmation: string;
  instagram_url: string | null;
  tiktok_url: string | null;
  facebook_url: string | null;
  website_url: string | null;
};

/** The salon's own link, else the way to its exact point, else a search for its address. */
export function directionsUrl(b: BusinessProfile, at?: Coords | null) {
  if (!safeUrl(b.maps_url) && at)
    return `https://www.google.com/maps/dir/?api=1&destination=${at.lat},${at.lng}`;
  return (
    safeUrl(b.maps_url) ??
    `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
      [b.name, b.address, b.area, b.city].filter(Boolean).join(" "),
    )}`
  );
}

/** Area and city are often the same word; never say it twice. */
export function placeLine(b: BusinessProfile, lang: string, withAddress = false) {
  const area = (lang === "ar" && b.area_ar) || b.area;
  const city = b.city === b.area ? null : b.city;
  return [withAddress ? b.address : null, area, city].filter(Boolean).join(", ");
}

/** Is it open right now, in words. Silent until the hours are known. */
export function OpenNow({
  hours,
  timezone,
}: {
  hours: BranchHoursRow[] | undefined;
  timezone: string | null;
}) {
  const { t: tc } = useTranslation("client");
  if (!hours?.length) return null;
  const today = hours.find((h) => h.weekday === todayWeekdayInTimezone(timezone));
  const status = todayOpenStatus(today, timezone);
  return (
    <span className="inline-flex items-center gap-1.5">
      <Clock aria-hidden className="size-4.5 text-muted-foreground" />
      <span className={status.open ? "font-semibold" : "text-muted-foreground"}>
        {status.open
          ? tc("open_until", { v1: formatHourLabel(status.closesAt) })
          : status.opensAt
            ? tc("opens", { v1: formatHourLabel(status.opensAt) })
            : tc("closed_today")}
      </span>
    </span>
  );
}

function Gallery({ name, photos }: { name: string; photos: ProfilePhoto[] }) {
  const { t: tc } = useTranslation("client");
  const [open, setOpen] = useState<number | null>(null);
  const [current, setCurrent] = useState(0);
  const mosaic = photos.length >= 3;
  const tiles = photos.slice(0, photos.length >= 5 ? 5 : 3);

  return (
    <div className="relative -mx-4 -mt-19 sm:-mx-6 lg:mx-0 lg:mt-5">
      {/* Phones and tablets: swipe. */}
      <div
        onScroll={(e) => {
          const el = e.currentTarget;
          setCurrent(Math.round(Math.abs(el.scrollLeft) / el.clientWidth));
        }}
        className={`scrollbar-hide flex h-56 snap-x snap-mandatory overflow-x-auto sm:h-96 ${mosaic ? "lg:hidden" : "lg:h-80 lg:rounded-4xl"}`}
      >
        {photos.map((p, i) => (
          <button
            key={p.id}
            type="button"
            onClick={() => setOpen(i)}
            aria-label={p.caption ?? tc("open_photo", { v1: i + 1 })}
            className="h-full w-full shrink-0 snap-center"
          >
            <img
              {...stockSources(p.src, "100vw")}
              alt={i === 0 ? tc("main_photo", { v1: name }) : ""}
              loading={i === 0 ? "eager" : "lazy"}
              fetchPriority={i === 0 ? "high" : undefined}
              className={`size-full ${isCover(p.src) ? "bg-[#ffe3f7] object-contain" : "object-cover"}`}
            />
          </button>
        ))}
      </div>
      {photos.length > 1 && (
        <span className="pointer-events-none absolute bottom-4 end-4 rounded-full bg-black/60 px-3 py-1 text-sm font-semibold text-white lg:hidden">
          {current + 1} / {photos.length}
        </span>
      )}

      {/* Computers: one large photo and the next ones beside it. */}
      {mosaic && (
        <div
          className={`hidden h-80 grid-rows-2 gap-2 overflow-hidden rounded-4xl lg:grid ${tiles.length === 5 ? "grid-cols-4" : "grid-cols-3"}`}
        >
          {tiles.map((p, i) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setOpen(i)}
              aria-label={p.caption ?? tc("open_photo", { v1: i + 1 })}
              className={`overflow-hidden bg-muted ${i === 0 ? "col-span-2 row-span-2" : ""}`}
            >
              <img
                {...stockSources(p.src, i === 0 ? "50vw" : "25vw")}
                alt=""
                loading="lazy"
                className="size-full object-cover transition-transform duration-300 hover:scale-[1.03]"
              />
            </button>
          ))}
        </div>
      )}
      {mosaic && (
        <Button
          variant="outline"
          onClick={() => setOpen(0)}
          className="absolute bottom-4 end-4 hidden bg-card lg:inline-flex"
        >
          <Images />
          {tc("see_all_photos", { v1: photos.length })}
        </Button>
      )}
      <PhotoViewer photos={photos} index={open} onClose={() => setOpen(null)} />
    </div>
  );
}

/** The salon's photos across the top; its cover when it has no gallery. */
export function BusinessGallery({ business }: { business: BusinessProfile }) {
  const { lang } = useLocale();
  const gallery = useBusinessGallery(business.id);
  const cover = business.cover_url ?? business.image_url;
  const photos: ProfilePhoto[] = gallery.data?.length
    ? gallery.data
    : [{ id: "cover", src: cover ?? coverFor(business.business_type), caption: null }];
  return <Gallery name={(lang === "ar" && business.name_ar) || business.name} photos={photos} />;
}

/** Top of a salon's page: who they are, are they good, are they open, where. */
export function BusinessIdentity({
  business,
  categories,
  hours,
  notJoined,
  at,
}: {
  business: BusinessProfile;
  categories: Category[];
  hours: BranchHoursRow[] | undefined;
  /** A real salon we list that has not joined: nobody could review it yet. */
  notJoined?: boolean;
  /** Its exact place, when known. */
  at?: Coords | null;
}) {
  const { t } = useTranslation("marketplace");
  const { lang } = useLocale();

  const name = (lang === "ar" && business.name_ar) || business.name;
  const category = businessCategoryLabel(
    categories,
    business.categories,
    lang,
    t("business_type_fallback"),
  );

  return (
    <div className="relative">
      <ProfileAvatar
        name={name}
        // No logo: the cover stands in, so the salon keeps a face of its own.
        src={business.logo_url ?? business.cover_url ?? business.image_url}
        className="-mt-10 size-20 ring-4 ring-background lg:ms-6 lg:-mt-14 lg:size-28"
      />
      <h1 className="mt-3 text-balance text-h1">
        {name}
        {business.is_verified && <VerifiedBadge className="ms-2 size-6 align-baseline" />}
      </h1>
      <p className="mt-1 text-lg text-muted-foreground">
        {category} · {placeLine(business, lang)}
      </p>
      <p className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
        <AudienceBadge audience={audienceOf(business)} />
        {!notJoined && (
          <a href="#reviews" className="inline-flex min-h-6 items-center">
            <RatingLine rating={Number(business.rating)} count={business.review_count} />
          </a>
        )}
        <OpenNow hours={hours} timezone={business.timezone} />
        {at && <DistanceTo at={at} />}
      </p>
    </div>
  );
}

/** How far the salon is. Asks for the position only when tapped. */
export function DistanceTo({ at }: { at: Coords }) {
  const { t: tc } = useTranslation("client");
  const { t } = useTranslation("marketplace");
  const geo = useUserLocation();
  if (geo.coords)
    return (
      <a href="#info" className="inline-flex min-h-6 items-center gap-1.5">
        <MapPin aria-hidden className="size-4 shrink-0" />
        {tc("km_from_you", { v1: haversineKm(geo.coords, at).toFixed(1) })}
      </a>
    );
  if (geo.status === "denied" || geo.status === "unsupported") return null;
  return (
    <button
      type="button"
      disabled={geo.status === "prompting"}
      onClick={() => void geo.request()}
      className="-my-2 inline-flex min-h-11 items-center gap-1.5 underline underline-offset-4"
    >
      <MapPin aria-hidden className="size-4 shrink-0" />
      {t("distance_ask")}
    </button>
  );
}

/** The salon in its own words, and where else to find it. After the services, never before. */
export function BusinessAbout({ business }: { business: BusinessProfile }) {
  const { t: tc } = useTranslation("client");
  const { lang } = useLocale();
  const about = (lang === "ar" && business.description_ar) || business.description;
  const links = [
    { icon: InstagramLogo, label: "Instagram", href: safeUrl(business.instagram_url) },
    { icon: TikTokLogo, label: "TikTok", href: safeUrl(business.tiktok_url) },
    { icon: FacebookLogo, label: "Facebook", href: safeUrl(business.facebook_url) },
    { icon: Globe, label: tc("website"), href: safeUrl(business.website_url) },
  ].filter((l) => l.href);
  if (!about && !links.length) return null;
  return (
    <div className="max-w-2xl space-y-4">
      {about && <p className="whitespace-pre-line text-pretty">{about}</p>}
      {links.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {links.map(({ icon: Icon, label, href }) => (
            <Button key={label} asChild variant="outline">
              <a href={href!} target="_blank" rel="noreferrer noopener">
                <Icon />
                {label}
              </a>
            </Button>
          ))}
        </div>
      )}
    </div>
  );
}

export function AddressLine({ business }: { business: BusinessProfile }) {
  const { lang } = useLocale();
  return (
    <p className="flex gap-2.5">
      <MapPin aria-hidden className="mt-0.5 size-5 shrink-0" />
      {placeLine(business, lang, true)}
    </p>
  );
}
