import { useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Clock, Share, Star } from "@/components/icons";
import { toast } from "sonner";

import { PropImage, propForService } from "@/components/shared/prop-image";
import { Button } from "@/components/ui/button";
import { PhotoViewer } from "@/features/business/components/photo-viewer";
import type { ProfilePhoto } from "@/features/business/use-business-gallery";
import { useCatalogLabels } from "@/features/business/catalog-labels";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";
import { picture } from "@/lib/pictures";

/** Building blocks shared by the salon page and the professional page, so both
 *  read the same way: identity, services, photos, reviews. */

export function ProfileSection({
  id,
  title,
  action,
  quiet,
  children,
}: {
  id: string;
  title: string;
  /** What it is is plain to see: the title is only read aloud, and the list starts higher. */
  quiet?: boolean;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="scroll-mt-24">
      <div
        className={cn("mb-3 flex min-h-11 items-center justify-between gap-3", quiet && "sr-only")}
      >
        <h2 id={`${id}-title`} className="text-h2">
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Jumps to the sections that exist. Plain links: they work without script. */
export function ProfileNav({ sections }: { sections: { id: string; label: string }[] }) {
  const { t: tc } = useTranslation("client");
  if (sections.length < 2) return null;
  return (
    <nav
      aria-label={tc("business_profile_sections")}
      className="scrollbar-hide -mx-4 flex gap-2 overflow-x-auto px-4 sm:-mx-6 sm:px-6"
    >
      {sections.map((s) => (
        <a
          key={s.id}
          href={`#${s.id}`}
          onClick={(e) => {
            e.preventDefault();
            document.getElementById(s.id)?.scrollIntoView({ behavior: "smooth", block: "start" });
          }}
          className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-secondary px-4 font-semibold transition-colors hover:bg-border"
        >
          {s.label}
        </a>
      ))}
    </nav>
  );
}

export function RatingLine({ rating, count }: { rating: number; count: number }) {
  const { t: tc } = useTranslation("client");
  if (count === 0) return <span className="font-semibold">{tc("new_on_dallty")}</span>;
  return (
    <span className="inline-flex items-center gap-1.5">
      <Star weight="fill" className="size-4.5 text-gold" />
      <span className="font-semibold">{rating.toFixed(1)}</span>
      <span className="text-muted-foreground">
        {count === 1 ? tc("reviews_one") : tc("reviews_count", { v1: count })}
      </span>
    </span>
  );
}

/** Opens the phone's own share menu (WhatsApp, Messenger...); copies the link
 *  where there is none. Shares the clean address, without booking parameters. */
export function ShareButton({
  title,
  path,
  compact,
}: {
  title: string;
  path: string;
  compact?: boolean;
}) {
  const { t: tc } = useTranslation("client");
  async function share() {
    const url = window.location.origin + path;
    if (navigator.share) {
      // Rejects when the person closes the share menu, which is not an error.
      await navigator.share({ title, url }).catch(() => undefined);
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      toast.success(tc("link_copied"));
    } catch {
      toast.error(tc("couldnt_copy_the_link"));
    }
  }
  if (compact) {
    return (
      <button
        type="button"
        onClick={() => void share()}
        aria-label={tc("share")}
        className="grid size-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-secondary"
      >
        <Share className="size-5" />
      </button>
    );
  }
  return (
    <Button variant="outline" onClick={() => void share()}>
      <Share />
      {tc("share")}
    </Button>
  );
}

export type ProfileService = {
  id: string;
  name: string;
  name_ar?: string | null;
  description: string | null;
  category: string;
  duration_minutes: number;
  price: number | string;
  discount_price: number | string | null;
  /** 0 for the most booked, then 1, 2... Nothing when it has no bookings. */
  popularity?: number;
};

/**
 * Types of service, with the type of the most booked service first. Until a salon has bookings:
 * the types with the most services first. Services without a price always come last in theirs.
 */
export function groupServices(services: ProfileService[]): [string, ProfileService[]][] {
  const groups = new Map<string, ProfileService[]>();
  for (const s of [...services].sort(
    (a, b) => Number(Number(a.price) === 0) - Number(Number(b.price) === 0),
  )) {
    groups.set(s.category, [...(groups.get(s.category) ?? []), s]);
  }
  const best = (list: ProfileService[]) =>
    Math.min(...list.map((s) => s.popularity ?? Number.MAX_SAFE_INTEGER));
  return [...groups].sort((a, b) => best(a[1]) - best(b[1]) || b[1].length - a[1].length);
}

export function ServiceList({
  services,
  currency,
  published,
  renderBook,
}: {
  services: ProfileService[];
  currency: string;
  /** The salon has not joined: we know what it publishes, not how long each service takes. */
  published?: boolean;
  /** The Book control of one row: a button in the salon page, a link elsewhere. */
  renderBook: (service: ProfileService, label: string) => ReactNode;
}) {
  const { t: tc } = useTranslation("client");
  const { lang } = useLocale();
  const { serviceCategory } = useCatalogLabels();
  const [only, setOnly] = useState<string | null>(null);

  const groups = groupServices(services);
  const shown = only ? groups.filter(([category]) => category === only) : groups;

  return (
    <div className="space-y-4">
      {groups.length > 1 && (
        <div className="scrollbar-hide -mx-4 flex gap-5 overflow-x-auto border-b px-4 sm:mx-0 sm:px-0">
          {[null, ...groups.map(([category]) => category)].map((category) => (
            <button
              key={category ?? "all"}
              type="button"
              aria-pressed={only === category}
              onClick={() => setOnly(category)}
              className={cn(
                "-mb-px min-h-11 shrink-0 border-b-2 font-semibold transition-colors",
                only === category
                  ? "border-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground",
              )}
            >
              {category ? serviceCategory(category) : tc("all")}
            </button>
          ))}
        </div>
      )}
      {shown.map(([category, list]) => (
        <section
          key={category}
          aria-label={serviceCategory(category)}
          className="rounded-3xl border bg-card px-4 sm:px-5"
        >
          {groups.length > 1 && !only && (
            <h3 className="flex items-center gap-2.5 pt-4 font-sans text-xl font-semibold">
              <PropImage name={propForService(category)} className="size-9" />
              {serviceCategory(category)}
              <span className="text-base font-normal text-muted-foreground">{list.length}</span>
            </h3>
          )}
          <ul className="divide-y">
            {list.map((s) => {
              const name = (lang === "ar" && s.name_ar) || s.name;
              return (
                <li key={s.id} className="flex items-center justify-between gap-4 py-3.5">
                  <div className="min-w-0">
                    <p className="text-lg font-semibold leading-snug">{name}</p>
                    {s.description && (
                      <p className="mt-0.5 line-clamp-2 text-muted-foreground">{s.description}</p>
                    )}
                    <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5">
                      {Number(s.price) === 0 ? (
                        <span className="text-muted-foreground">{tc("price_on_request")}</span>
                      ) : (
                        <span className="font-semibold">
                          {formatMoney(Number(s.discount_price ?? s.price), currency, lang)}
                        </span>
                      )}
                      {s.discount_price != null && (
                        <s className="text-sm text-muted-foreground">
                          {formatMoney(Number(s.price), currency, lang)}
                        </s>
                      )}
                      {!published && (
                        <span className="inline-flex items-center gap-1 text-muted-foreground">
                          <Clock aria-hidden className="size-4" />
                          {s.duration_minutes} {tc("min_2")}
                        </span>
                      )}
                    </p>
                  </div>
                  {renderBook(s, tc("book_named", { v1: name }))}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

const FIRST_PHOTOS = 9;

/** Square grid, as on Instagram or TikTok. Tap to see one full screen. */
export function PhotoGrid({ photos }: { photos: ProfilePhoto[] }) {
  const { t: tc } = useTranslation("client");
  const [open, setOpen] = useState<number | null>(null);
  const rest = photos.length - FIRST_PHOTOS;
  // Widen the first photo so the last row is always full.
  const lead = ["aspect-square", "col-span-3 aspect-[2/1]", "col-span-2 h-full"][
    Math.min(photos.length, FIRST_PHOTOS) % 3
  ];
  return (
    <>
      <div className="grid grid-cols-3 gap-1.5 overflow-hidden rounded-3xl sm:gap-2">
        {photos.slice(0, FIRST_PHOTOS).map((photo, i) => {
          const more = i === FIRST_PHOTOS - 1 && rest > 0;
          return (
            <button
              key={photo.id}
              type="button"
              onClick={() => setOpen(i)}
              aria-label={photo.caption ?? tc("open_photo", { v1: i + 1 })}
              className={cn("relative overflow-hidden bg-muted", i === 0 ? lead : "aspect-square")}
            >
              <img
                src={photo.src}
                alt=""
                loading="lazy"
                className="absolute inset-0 size-full object-cover transition-transform duration-300 hover:scale-105"
              />
              {photo.before && (
                <span className="absolute bottom-2 start-2 rounded-full bg-card px-2 py-0.5 text-xs font-semibold">
                  {tc("before_after")}
                </span>
              )}
              {more && (
                <span className="absolute inset-0 grid place-items-center bg-foreground/60 text-2xl font-semibold text-white">
                  +{rest}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <PhotoViewer photos={photos} index={open} onClose={() => setOpen(null)} />
    </>
  );
}

/** Photo or first letter. Salons get a rounded square, people a circle. */
export function ProfileAvatar({
  name,
  src,
  person,
  className,
}: {
  name: string;
  src: string | null | undefined;
  person?: boolean;
  className?: string;
}) {
  const shape = cn("shrink-0", person ? "rounded-full" : "rounded-3xl", className);
  return src ? (
    <img src={picture(src)} alt="" className={cn("bg-card object-cover", shape)} />
  ) : (
    <span
      aria-hidden
      className={cn("grid place-items-center bg-primary text-4xl font-semibold text-lime", shape)}
    >
      {name.trim().slice(0, 1).toUpperCase()}
    </span>
  );
}

/** Phones and tablets: the one main action, always in reach. */
export function StickyBook({ children, aboveNav }: { children: ReactNode; aboveNav?: boolean }) {
  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-x-0 z-40 px-3 lg:hidden [&>*]:pointer-events-auto [&>*]:mx-auto [&>*]:flex [&>*]:w-full [&>*]:max-w-md [&>*]:rounded-full [&>*]:shadow-elevation-medium",
        aboveNav
          ? "above-nav bottom-[calc(5.25rem+env(safe-area-inset-bottom))]"
          : "bottom-[max(1rem,env(safe-area-inset-bottom))]",
      )}
    >
      {children}
    </div>
  );
}

export function MadeWithDallty() {
  const { t: tc } = useTranslation("client");
  return (
    <p className="border-t py-8 text-center text-muted-foreground">
      {tc("online_booking_by")}{" "}
      <Link
        to="/"
        className="inline-flex min-h-11 items-center font-semibold text-foreground underline underline-offset-4"
      >
        Dallty
      </Link>
    </p>
  );
}
