import { useMemo, type ComponentType } from "react";
import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import {
  ArrowLeft,
  Brush,
  Certificate,
  Drop,
  Flower,
  Globe,
  HairDryer,
  Hand,
  Lotus,
  MapPin,
  Scissors,
  Star,
  type Icon,
} from "@/components/icons";

import { FacebookLogo, InstagramLogo, TikTokLogo } from "@/components/shared/brand-icons";
import { BottomNav } from "@/components/shared/bottom-nav";
import { EmptyState } from "@/components/shared/empty-state";
import { FavoriteButton } from "@/features/business/components/favorite-button";
import {
  MadeWithDallty,
  PhotoGrid,
  ProfileSection,
  ServiceList,
  ShareButton,
  StickyBook,
  type ProfileService,
} from "@/features/business/components/profile-kit";
import { VerifiedBadge } from "@/components/shared/verified-badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/use-auth";
import { byPopularity, popularServices } from "@/features/business/popular-services";
import { fetchGallery } from "@/features/business/use-business-gallery";
import { BusinessTeam } from "@/features/business/components/business-team";
import { useCatalogLabels } from "@/features/business/catalog-labels";
import { useDateFormat } from "@/hooks/use-date-format";
import { supabase } from "@/integrations/supabase/client";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { proIdRange, proParam, profileHead, safeUrl } from "@/features/business/public-profile";
import { DEFAULT_SEARCH } from "@/features/search/search-params";
import { cn } from "@/lib/utils";

/** Only columns the public may read; email and phone are not among them. */
async function fetchPro(param: string) {
  const range = proIdRange(param);
  if (!range) return null;
  const { data, error } = await supabase
    .from("staff")
    .select(
      "id, full_name, full_name_ar, title, title_ar, avatar_url, bio, experience_years, languages, certificates, portfolio, social_links, businesses(id, slug, name, name_ar, area, area_ar, city, address, currency, image_url, cover_url, logo_url, is_active, business_type, categories, amenities, owner_id)",
    )
    .gte("id", range.from)
    .lte("id", range.to)
    .eq("is_active", true)
    .limit(5);
  if (error) throw error;
  // Two people could share the first characters of an id: the name settles it.
  const pro = data.find((p) => proParam(p.full_name, p.id) === param) ?? data[0];
  if (!pro?.businesses?.is_active) return null;

  const salonId = pro.businesses.id;
  const [links, reviews, badge, offered, popular, gallery, team] = await Promise.all([
    supabase.from("staff_services").select("service_id").eq("staff_id", pro.id),
    supabase
      .from("reviews")
      .select("id, rating, body, created_at")
      .eq("staff_id", pro.id)
      .eq("is_hidden", false)
      .order("created_at", { ascending: false })
      .limit(100),
    // On its own: if it fails the page simply shows no badge.
    supabase.from("staff").select("is_verified").eq("id", pro.id).maybeSingle(),
    supabase
      .from("services")
      .select("id, name, name_ar, description, category, duration_minutes, price, discount_price")
      .eq("business_id", salonId)
      .eq("is_active", true)
      .order("price"),
    popularServices(salonId),
    fetchGallery(salonId).catch(() => []),
    supabase
      .from("staff")
      .select("id, full_name, full_name_ar, title, title_ar, avatar_url, is_verified")
      .eq("business_id", salonId)
      .eq("is_active", true)
      .neq("id", pro.id)
      .limit(12),
  ]);
  if (links.error) throw links.error;
  if (reviews.error) throw reviews.error;
  if (offered.error) throw offered.error;
  const own = new Set(links.data.map((l) => l.service_id));
  const all: ProfileService[] = byPopularity(offered.data, popular);

  return {
    ...pro,
    salon: pro.businesses,
    verified: badge.data?.is_verified ?? false,
    services: all.filter((service) => own.has(service.id)),
    // What the salon shows, for someone who has not filled in their own page yet.
    salonServices: all,
    salonPhotos: gallery,
    team: team.data ?? [],
    reviews: reviews.data,
  };
}

function average(reviews: { rating: number }[]) {
  return reviews.length ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length : 0;
}

import { coverFor } from "@/features/business/stock-photo";
import { picture } from "@/lib/pictures";

export const Route = createFileRoute("/pro/$proId")({
  staleTime: 60_000,
  loader: async ({ params }) => {
    const pro = await fetchPro(params.proId);
    if (!pro) throw notFound();
    return pro;
  },
  head: ({ loaderData: pro, match }) => {
    if (!pro) return { meta: [{ title: "Dallty" }] };
    const { lang } = match.context;
    const ar = lang === "ar";
    const name = (ar && pro.full_name_ar) || pro.full_name;
    const title = (ar && pro.title_ar) || pro.title;
    const salon = (ar && pro.salon.name_ar) || pro.salon.name;
    return profileHead({
      lang,
      title: [name, title, salon].filter(Boolean).join(" · "),
      description: pro.bio,
      image: pro.portfolio?.[0] ?? pro.avatar_url ?? pro.salon.cover_url ?? pro.salon.image_url,
      path: `/pro/${proParam(pro.full_name, pro.id)}`,
      jsonLd: {
        "@type": "Person",
        name: pro.full_name,
        jobTitle: pro.title || undefined,
        worksFor: { "@type": "HealthAndBeautyBusiness", name: pro.salon.name },
      },
    });
  },
  errorComponent: () => <ProProblem />,
  notFoundComponent: () => <ProProblem />,
  component: ProPage,
});

function ProProblem() {
  const { t: tc } = useTranslation("client");
  return (
    <main className="grid min-h-dvh place-items-center">
      <EmptyState
        prop="chair"
        title={tc("pro_not_found")}
        subtitle={tc("the_link_may_be_out_of")}
        action={
          <Button asChild variant="lime" size="lg">
            <Link to="/search" search={DEFAULT_SEARCH}>
              {tc("browse_shops")}
            </Link>
          </Button>
        }
      />
    </main>
  );
}

const SOCIAL: Record<string, { icon: ComponentType; label: string }> = {
  instagram: { icon: InstagramLogo, label: "Instagram" },
  facebook: { icon: FacebookLogo, label: "Facebook" },
  tiktok: { icon: TikTokLogo, label: "TikTok" },
};

const NO_RATINGS = new Map<string, { avg: number; count: number }>();

/** The tool or the plant that stands for each kind of work. */
const CRAFT: Record<string, Icon> = {
  hair: HairDryer,
  barber: Scissors,
  nails: Hand,
  makeup: Brush,
  facial: Drop,
  waxing: Flower,
  spa: Lotus,
  massage: Lotus,
};

function Tags({ title, items }: { title: string; items: { label: string; icon?: Icon }[] }) {
  if (!items.length) return null;
  return (
    <div>
      <h3 className="mb-2 font-semibold">{title}</h3>
      <ul className="flex flex-wrap gap-2">
        {items.map(({ label, icon: TagIcon }) => (
          <li
            key={label}
            className="flex min-h-11 items-center gap-2 rounded-full bg-secondary px-4 py-1.5"
          >
            {TagIcon && <TagIcon aria-hidden weight="duotone" className="size-5.5 shrink-0" />}
            {label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** One person's page, made to be shared: who, their work, book with them. */
function ProPage() {
  const pro = Route.useLoaderData();
  const { t: tc } = useTranslation("client");
  const { t } = useTranslation("common");
  const { lang } = useLocale();
  const { user } = useAuth();
  const router = useRouter();
  const navigate = Route.useNavigate();
  const formatDate = useDateFormat();
  const ar = lang === "ar";

  const { salon, reviews, team } = pro;
  const { serviceCategory } = useCatalogLabels();
  const ownServices = pro.services.length > 0;
  const services = ownServices ? pro.services : pro.salonServices;
  const ownPhotos = Boolean(pro.portfolio?.length);
  const name = (ar && pro.full_name_ar) || pro.full_name;
  const firstName = name.split(" ")[0];
  const title = (ar && pro.title_ar) || pro.title;
  const salonName = (ar && salon.name_ar) || salon.name;
  const area = (ar && salon.area_ar) || salon.area;
  const cover = picture(salon.cover_url ?? salon.image_url ?? coverFor(salon.business_type));
  const path = `/pro/${proParam(pro.full_name, pro.id)}`;
  const photos = useMemo(
    () =>
      pro.portfolio?.length
        ? pro.portfolio.map((src) => ({ id: src, src, caption: null }))
        : pro.salonPhotos,
    [pro.portfolio, pro.salonPhotos],
  );
  const socials = Object.entries((pro.social_links ?? {}) as Record<string, string>)
    .map(([key, url]) => ({ key, url: safeUrl(url) }))
    .filter((s) => s.url);
  const facts = [
    reviews.length > 0 && {
      star: true,
      value: average(reviews).toFixed(1),
      label: reviews.length === 1 ? tc("reviews_one") : tc("reviews_count", { v1: reviews.length }),
    },
    pro.experience_years != null &&
      pro.experience_years > 0 && {
        star: false,
        value: String(pro.experience_years),
        label: tc("years_experience"),
      },
    services.length > 0 && {
      star: false,
      value: String(services.length),
      label: ownServices ? tc("services") : tc("salon_services"),
    },
  ].filter((f) => !!f);
  // The kinds of work they do, as their own services say.
  const specialties = [...new Set(pro.services.map((s) => s.category))].map((kind) => ({
    label: serviceCategory(kind),
    icon: CRAFT[kind.toLowerCase()],
  }));
  const languages = pro.languages ?? [];
  const certificates = pro.certificates ?? [];
  const hasAbout =
    Boolean(pro.bio) || specialties.length > 0 || languages.length > 0 || certificates.length > 0;

  const notJoined = !salon.owner_id;
  const canBook = notJoined || services.length > 0;

  const bookLink = (service?: string) => ({
    to: "/business/$businessSlug" as const,
    params: { businessSlug: salon.slug },
    search: { book: true, tab: "book" as const, staff: pro.id, service },
  });

  return (
    <div className="min-h-dvh pb-nav-safe lg:pb-0">
      <header className="sticky top-0 z-40 px-3 pt-3 sm:px-4">
        <div className="glass-chrome mx-auto flex max-w-5xl items-center gap-1 rounded-4xl p-1.5">
          <button
            type="button"
            onClick={() =>
              router.history.canGoBack()
                ? router.history.back()
                : void navigate({
                    to: "/business/$businessSlug",
                    params: { businessSlug: salon.slug },
                  })
            }
            aria-label={tc("back")}
            className="grid size-11 shrink-0 place-items-center rounded-full transition-colors hover:bg-secondary"
          >
            <ArrowLeft className="size-5 rtl:rotate-180" />
          </button>
          <p className="truncate font-semibold">{name}</p>
          {pro.verified && <VerifiedBadge />}
          <span className="me-auto" />
          <ShareButton compact title={name} path={path} />
          {user && <FavoriteButton kind="staff" targetId={pro.id} label={name} />}
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 pb-24 sm:px-6 lg:pb-0">
        {/* The poster: phones put the name on the photo, computers beside it. */}
        <div className="grid grid-cols-1 lg:mt-8 lg:grid-cols-[26rem_minmax(0,1fr)] lg:grid-rows-[1fr_auto_auto_1fr] lg:gap-x-14">
          <div className="relative -mx-4 -mt-19 h-[min(34rem,70svh)] overflow-hidden bg-primary [grid-area:1/1] sm:-mx-6 lg:m-0 lg:h-[34rem] lg:rounded-4xl lg:[grid-area:1/1/5/2]">
            <img
              src={pro.avatar_url ?? cover}
              alt={pro.avatar_url ? name : ""}
              fetchPriority="high"
              className={cn(
                "size-full object-cover",
                pro.avatar_url ? "object-[50%_25%]" : "opacity-70",
              )}
            />
            {!pro.avatar_url && (
              // No portrait yet: their initial over a photo of the place where they work.
              <span
                aria-hidden
                className="absolute inset-x-0 top-28 mx-auto grid size-36 place-items-center rounded-full border-4 border-white bg-primary-surface text-6xl font-semibold text-primary-surface-foreground lg:top-1/2 lg:size-48 lg:-translate-y-1/2 lg:text-7xl"
              >
                {name.charAt(0).toUpperCase()}
              </span>
            )}
            <div
              aria-hidden
              className="absolute inset-x-0 bottom-0 h-3/5 bg-linear-to-t from-black/85 via-black/45 to-transparent lg:hidden"
            />
          </div>

          <div className="relative self-end pb-6 text-white [grid-area:1/1] lg:pb-0 lg:text-foreground lg:[grid-area:2/2]">
            <h1 className="text-balance font-heading text-5xl font-semibold leading-none lg:text-7xl">
              {name}
              {pro.verified && <VerifiedBadge className="ms-3 size-8 align-baseline lg:size-11" />}
            </h1>
            {title && <p className="mt-3 text-xl font-semibold lg:text-2xl">{title}</p>}
            <p className="mt-1.5 flex items-start gap-1.5 text-lg">
              <MapPin aria-hidden className="mt-1 size-5 shrink-0" />
              <span>
                <Link
                  to="/business/$businessSlug"
                  params={{ businessSlug: salon.slug }}
                  className="font-semibold underline underline-offset-4"
                >
                  {salonName}
                </Link>
                {area && <> · {area}</>}
              </span>
            </p>
          </div>

          <div className="mt-6 lg:[grid-area:3/2]">
            {facts.length > 0 && (
              <dl className="grid max-w-xl auto-cols-fr grid-flow-col gap-2">
                {facts.map(({ star, value, label }) => (
                  <div key={label} className="flex flex-col rounded-2xl bg-secondary p-4">
                    <dd className="flex items-center gap-2 text-h1 leading-none">
                      {value}
                      {star && <Star aria-hidden weight="fill" className="size-6 text-gold" />}
                    </dd>
                    <dt className="order-last mt-1 text-sm leading-tight text-muted-foreground">
                      {label}
                    </dt>
                  </div>
                ))}
              </dl>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-2">
              {canBook && (
                <Button asChild variant="lime" size="lg" className="me-2 hidden lg:inline-flex">
                  <Link {...bookLink()}>{tc("book_with", { v1: firstName })}</Link>
                </Button>
              )}
              {socials.map(({ key, url }) => {
                const { icon: Icon, label } = SOCIAL[key.toLowerCase()] ?? {
                  icon: Globe,
                  label: key,
                };
                return (
                  <a
                    key={key}
                    href={url!}
                    target="_blank"
                    rel="noreferrer noopener"
                    aria-label={label}
                    className="grid size-12 place-items-center rounded-full border bg-card transition-colors hover:bg-secondary [&_svg]:size-6"
                  >
                    <Icon />
                  </a>
                );
              })}
              <ShareButton title={name} path={path} />
            </div>
          </div>
        </div>

        <div className="mt-10 space-y-14 pb-12 lg:mt-14">
          {hasAbout && (
            <ProfileSection id="about" title={tc("about_pro", { v1: firstName })}>
              <div className="space-y-5 rounded-3xl border bg-card p-5 sm:p-6">
                {pro.bio && (
                  <p className="max-w-2xl whitespace-pre-line text-pretty text-lg">{pro.bio}</p>
                )}
                <Tags title={tc("specialties")} items={specialties} />
                <Tags
                  title={tc("languages_spoken")}
                  items={languages.map((label) => ({ label }))}
                />
                <Tags
                  title={tc("certifications")}
                  items={certificates.map((label) => ({ label, icon: Certificate }))}
                />
              </div>
            </ProfileSection>
          )}

          {photos.length > 0 && (
            <ProfileSection id="work" title={tc(ownPhotos ? "my_work" : "salon_photos")}>
              <PhotoGrid photos={photos} />
            </ProfileSection>
          )}

          {(!notJoined || services.length > 0) && (
            <ProfileSection
              id="services"
              title={tc(ownServices || !services.length ? "services_prices" : "salon_services")}
            >
              {services.length > 0 ? (
                <ServiceList
                  services={services}
                  currency={salon.currency}
                  published={notJoined}
                  renderBook={(s, label) => (
                    <Button asChild>
                      <Link {...bookLink(s.id)} aria-label={label}>
                        {tc("book")}
                      </Link>
                    </Button>
                  )}
                />
              ) : (
                <p className="text-muted-foreground">
                  {tc("doesnt_have_any_services_assigned_yet", { v1: name })}
                </p>
              )}
            </ProfileSection>
          )}

          {reviews.length > 0 && (
            <ProfileSection id="reviews" title={tc("reviews")}>
              <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {reviews.slice(0, 6).map((r) => (
                  <li key={r.id} className="rounded-3xl bg-secondary p-6">
                    <p className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-semibold">
                        <Star weight="fill" className="size-4.5 text-gold" />
                        {r.rating} / 5
                      </span>
                      <span className="text-sm text-muted-foreground">
                        {formatDate(new Date(r.created_at), "d MMM yyyy")}
                      </span>
                    </p>
                    {r.body && <p className="mt-3 text-pretty text-lg">{r.body}</p>}
                  </li>
                ))}
              </ul>
            </ProfileSection>
          )}

          <ProfileSection id="where" title={tc("location")}>
            <Link
              to="/business/$businessSlug"
              params={{ businessSlug: salon.slug }}
              className="flex items-center gap-4 rounded-3xl border bg-card p-4 transition-colors hover:border-primary/50"
            >
              <img
                src={cover}
                alt=""
                loading="lazy"
                className="size-20 shrink-0 rounded-2xl object-cover"
              />
              <span className="min-w-0">
                <span className="block text-lg font-semibold">{salonName}</span>
                <span className="mt-0.5 flex gap-1.5 text-muted-foreground">
                  <MapPin aria-hidden className="mt-0.5 size-4.5 shrink-0" />
                  {[salon.address, area, salon.city === salon.area ? null : salon.city]
                    .filter(Boolean)
                    .join(", ")}
                </span>
              </span>
            </Link>
          </ProfileSection>

          {team.length > 0 && (
            <ProfileSection id="team" title={tc("same_salon")}>
              <BusinessTeam staff={team} ratings={NO_RATINGS} />
            </ProfileSection>
          )}
        </div>
        <MadeWithDallty />
      </main>

      {canBook && (
        <StickyBook aboveNav>
          <Button asChild variant="lime" size="lg">
            <Link {...bookLink()}>{tc("book_with", { v1: firstName })}</Link>
          </Button>
        </StickyBook>
      )}
      <BottomNav
        tabs={[
          t("nav.home"),
          t("nav.search"),
          t("nav.bookings"),
          t("nav.favorites"),
          t("nav.profile"),
        ]}
      />
    </div>
  );
}
