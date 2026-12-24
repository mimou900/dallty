import { useMemo, type ComponentType } from "react";
import { createFileRoute, Link, notFound, useRouter } from "@tanstack/react-router";
import { ArrowLeft, Globe, MapPin, Phone, Star } from "@/components/icons";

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
import { PropImage, propForConfirmed, propForService } from "@/components/shared/prop-image";
import { VerifiedBadge } from "@/components/shared/verified-badge";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/use-auth";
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
      "id, full_name, full_name_ar, title, title_ar, avatar_url, bio, experience_years, languages, certificates, portfolio, social_links, businesses(id, slug, name, name_ar, area, area_ar, city, address, currency, image_url, cover_url, logo_url, is_active, business_type, amenities, owner_id, phone)",
    )
    .gte("id", range.from)
    .lte("id", range.to)
    .eq("is_active", true)
    .limit(5);
  if (error) throw error;
  // Two people could share the first characters of an id: the name settles it.
  const pro = data.find((p) => proParam(p.full_name, p.id) === param) ?? data[0];
  if (!pro?.businesses?.is_active) return null;

  const [links, reviews, badge] = await Promise.all([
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
  ]);
  if (links.error) throw links.error;
  if (reviews.error) throw reviews.error;
  const ids = links.data.map((l) => l.service_id);
  const services = ids.length
    ? await supabase
        .from("services")
        .select("id, name, name_ar, description, category, duration_minutes, price, discount_price")
        .in("id", ids)
        .eq("is_active", true)
        .order("price")
    : { data: [], error: null };
  if (services.error) throw services.error;

  return {
    ...pro,
    salon: pro.businesses,
    verified: badge.data?.is_verified ?? false,
    services: services.data as ProfileService[],
    reviews: reviews.data,
  };
}

function average(reviews: { rating: number }[]) {
  return reviews.length ? reviews.reduce((sum, r) => sum + r.rating, 0) / reviews.length : 0;
}

import { coverFor } from "@/features/business/stock-photo";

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

  const { salon, services, reviews } = pro;
  const name = (ar && pro.full_name_ar) || pro.full_name;
  const firstName = name.split(" ")[0];
  const title = (ar && pro.title_ar) || pro.title;
  const salonName = (ar && salon.name_ar) || salon.name;
  const area = (ar && salon.area_ar) || salon.area;
  const path = `/pro/${proParam(pro.full_name, pro.id)}`;
  const photos = useMemo(
    () => (pro.portfolio ?? []).map((src) => ({ id: src, src, caption: null })),
    [pro.portfolio],
  );
  const socials = Object.entries((pro.social_links ?? {}) as Record<string, string>)
    .map(([key, url]) => ({ key, url: safeUrl(url) }))
    .filter((s) => s.url);
  const facts = [
    reviews.length > 0 && {
      value: average(reviews).toFixed(1),
      label: reviews.length === 1 ? tc("reviews_one") : tc("reviews_count", { v1: reviews.length }),
      star: true,
    },
    pro.experience_years != null &&
      pro.experience_years > 0 && {
        value: String(pro.experience_years),
        label: tc("years_experience"),
      },
    services.length > 0 && { value: String(services.length), label: tc("services") },
  ].filter((f) => !!f);
  const details = [
    { label: tc("languages_spoken"), value: pro.languages?.join(", ") },
    { label: tc("certifications"), value: pro.certificates?.join(", ") },
  ].filter((d) => d.value);
  const forMen =
    propForConfirmed({
      category: services[0]?.category,
      salonType: salon.business_type,
      amenities: salon.amenities,
    }) === "chair";

  // Their salon has not joined Dallty: people call it, nobody books here.
  const callNumber = salon.owner_id ? null : salon.phone;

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
          <div
            className={cn(
              "relative -mx-4 -mt-19 overflow-hidden [grid-area:1/1] sm:-mx-6 lg:m-0 lg:h-[36rem] lg:rounded-4xl lg:[grid-area:1/1/5/2]",
              pro.avatar_url ? "h-[min(36rem,78svh)]" : "h-[31rem]",
              forMen ? "bg-primary-surface" : "bg-pink-soft",
            )}
          >
            {pro.avatar_url ? (
              <>
                <img
                  src={pro.avatar_url}
                  alt={name}
                  fetchPriority="high"
                  className="size-full object-cover object-[50%_25%]"
                />
                <div
                  aria-hidden
                  className="absolute inset-x-0 bottom-0 h-3/5 bg-linear-to-t from-black/85 via-black/45 to-transparent lg:hidden"
                />
              </>
            ) : (
              <PropImage
                name={propForService(services[0]?.category)}
                eager
                className="absolute inset-x-0 top-20 mx-auto size-56 lg:top-1/2 lg:size-80 lg:-translate-y-1/2"
              />
            )}
          </div>

          <div
            className={cn(
              "relative self-end pb-6 [grid-area:1/1] lg:pb-0 lg:[grid-area:2/2]",
              pro.avatar_url && "text-white lg:text-foreground",
            )}
          >
            <h1 className="text-balance font-heading text-5xl font-semibold leading-none lg:text-7xl">
              {name}
              {pro.verified && <VerifiedBadge className="ms-3 size-8 align-baseline lg:size-11" />}
            </h1>
            <p className="mt-3 text-lg lg:text-xl">
              {title && <>{title} · </>}
              <Link
                to="/business/$businessSlug"
                params={{ businessSlug: salon.slug }}
                className="font-semibold underline underline-offset-4"
              >
                {salonName}
              </Link>
            </p>
          </div>

          <div className="mt-6 lg:[grid-area:3/2]">
            {facts.length > 0 && (
              <dl className="flex flex-wrap gap-x-8 gap-y-4">
                {facts.map((f) => (
                  <div key={f.label} className="flex flex-col-reverse justify-end">
                    <dt className="text-muted-foreground">{f.label}</dt>
                    <dd className="flex items-center gap-1.5 text-h2">
                      {"star" in f && <Star weight="fill" className="size-6 text-gold" />}
                      {f.value}
                    </dd>
                  </div>
                ))}
              </dl>
            )}

            {pro.bio && (
              <p className="mt-5 max-w-xl whitespace-pre-line text-pretty text-lg">{pro.bio}</p>
            )}

            <div className="mt-6 flex flex-wrap items-center gap-2">
              {callNumber && (
                <Button asChild variant="lime" size="lg" className="me-2 hidden lg:inline-flex">
                  <a href={`tel:${callNumber}`}>
                    <Phone />
                    {tc("call")} <span dir="ltr">{callNumber}</span>
                  </a>
                </Button>
              )}
              {!callNumber && services.length > 0 && (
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
          {photos.length > 0 && (
            <ProfileSection id="work" title={tc("my_work")}>
              <PhotoGrid photos={photos} />
            </ProfileSection>
          )}

          {(!callNumber || services.length > 0) && (
            <ProfileSection id="services" title={tc("services_prices")}>
              {services.length > 0 ? (
                <ServiceList
                  services={services}
                  currency={salon.currency}
                  renderBook={
                    callNumber
                      ? undefined
                      : (s, label) => (
                          <Button asChild>
                            <Link {...bookLink(s.id)} aria-label={label}>
                              {tc("book")}
                            </Link>
                          </Button>
                        )
                  }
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
                src={salon.cover_url ?? salon.image_url ?? coverFor(salon.business_type)}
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
            {details.length > 0 && (
              <dl className="mt-6 space-y-3">
                {details.map((d) => (
                  <div key={d.label}>
                    <dt className="font-semibold">{d.label}</dt>
                    <dd className="text-muted-foreground">{d.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </ProfileSection>
        </div>
        <MadeWithDallty />
      </main>

      {callNumber && (
        <StickyBook aboveNav>
          <Button asChild variant="lime" size="lg">
            <a href={`tel:${callNumber}`}>
              <Phone />
              {tc("call")}
            </a>
          </Button>
        </StickyBook>
      )}
      {!callNumber && services.length > 0 && (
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
