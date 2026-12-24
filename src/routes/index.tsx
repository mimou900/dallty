import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";

import { BottomNav } from "@/components/shared/bottom-nav";
import { CalendarDays, Check, CreditCard, Loader, MapPin } from "@/components/icons";
import { BusinessCard, BusinessCardSkeleton } from "@/features/business/components/business-card";
import { Footer } from "@/components/shared/footer/footer";
import { PropImage, type PropName } from "@/components/shared/prop-image";
import { EMPTY_SELECTION, SearchBar } from "@/features/search/components/search-bar";
import { Questions } from "@/components/shared/questions";
import { SectionHeader } from "@/components/shared/section-header";
import { ThreeSteps } from "@/components/shared/three-steps";
import { SiteHeader } from "@/components/shared/site-nav";
import { Button } from "@/components/ui/button";
import {
  mapSearchRowToLiveBusiness,
  useLiveBusinesses,
  type SearchRow,
} from "@/features/business/use-live-businesses";
import {
  fetchBusinessGalleries,
  useBusinessGalleries,
  type GalleryImage,
} from "@/features/business/use-business-galleries";
import { busiestAreas } from "@/features/search/busiest-areas";
import { haversineKm, useUserLocation } from "@/features/search/use-user-location";
import { dirFor, useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { searchBusinesses } from "@/features/search/api/marketplace-search.functions";
import { getDefaultCountry } from "@/lib/reference-data";
import { DEFAULT_SEARCH, locationPatch, servicePatch } from "@/features/search/search-params";

/** Salons on the homepage. */
const SHOWN = 8;
/** Fetched, so that the nearest ones can be picked from all of them. */
const FETCHED = 40;

export const Route = createFileRoute("/")({
  // Matches useLiveBusinesses' staleTime, so a same-session revisit is instant.
  staleTime: 2 * 60 * 1000,
  // Fetched during SSR so the first response already carries real cards. A
  // failure falls back to the client fetch and its own error state.
  loader: async (): Promise<{
    recommended: SearchRow[] | null;
    galleries?: Record<string, GalleryImage[]>;
  }> => {
    try {
      const { results } = await searchBusinesses({
        data: { countryCode: getDefaultCountry().iso_code, limit: FETCHED },
      });
      // Mapped in the page, not here: loaders ship in the first script everyone downloads.
      // Without the photos the page still shows, and asks for them itself.
      const galleries = await fetchBusinessGalleries(
        results.slice(0, SHOWN).map((b) => b.id),
      ).catch(() => undefined);
      return { recommended: results, galleries };
    } catch {
      return { recommended: null };
    }
  },
  head: () => ({
    meta: [
      { title: "Dallty: book salons, barbers and spas in Algeria" },
      {
        name: "description",
        content:
          "Find salons, barbers, nail studios and spas near you in Algeria, see free times and book online.",
      },
      { property: "og:title", content: "Dallty: book salons, barbers and spas in Algeria" },
      {
        property: "og:description",
        content: "Find a salon near you, see free times and book online.",
      },
    ],
  }),
  component: Index,
});

/** `category` values are the exact names businesses choose at signup, which is
 *  what the search function filters on. */
const CATEGORIES: { key: string; category: string; prop: PropName }[] = [
  { key: "hair", category: "Hair Salon", prop: "hair" },
  { key: "barber", category: "Barbershop", prop: "barber" },
  { key: "nails", category: "Nail Salon", prop: "nails" },
  { key: "makeup", category: "Makeup Studio", prop: "makeup" },
  { key: "skin", category: "Skincare", prop: "skin" },
  { key: "massage", category: "Massage", prop: "massage" },
  { key: "spa", category: "Spa", prop: "spa" },
  { key: "waxing", category: "Waxing", prop: "waxing" },
];

function Index() {
  const { lang } = useLocale();
  const { t } = useTranslation(["marketplace", "common"]);
  const navigate = useNavigate();
  const geo = useUserLocation();
  const { recommended: seed, galleries: seedPhotos } = Route.useLoaderData();
  const {
    data: businesses,
    isLoading,
    isError,
    refetch,
  } = useLiveBusinesses(
    getDefaultCountry().iso_code,
    FETCHED,
    seed?.map(mapSearchRowToLiveBusiness),
  );
  // Once the visitor has shared their position: the nearest first, with the distance.
  const near = geo.coords;
  const [asked, setAsked] = useState(false);
  const salons = (businesses ?? []).map((b) => ({
    ...b,
    km:
      near && b.lat != null && b.lng != null ? haversineKm(near, { lat: b.lat, lng: b.lng }) : null,
  }));
  if (near) salons.sort((a, b) => (a.km ?? Infinity) - (b.km ?? Infinity));
  // Only the kinds that some salon here offers, so a choice is never empty.
  const kinds = CATEGORIES.filter((c) => salons.some((b) => b.businessType === c.category));
  const [kind, setKind] = useState<string | null>(null);
  const recommended = salons.filter((b) => !kind || b.businessType === kind).slice(0, SHOWN);
  const areas = busiestAreas(salons);
  // Like shelves: who is open at this moment, then the areas with the most salons.
  const open = salons.filter((b) => b.open);
  const rows = [
    { title: t("open_now_title"), salons: open.slice(0, 10), search: undefined },
    ...areas.slice(0, 2).map((area) => ({
      title: t("in_area", { v1: lang === "ar" ? area.nameAr : area.name }),
      salons: salons.filter((b) => b.en.area === area.name).slice(0, 10),
      search: { ...DEFAULT_SEARCH, state: area.state, city: area.name },
    })),
  ].filter((row) => row.salons.length > 2);
  const galleries = useBusinessGalleries(
    recommended.map((b) => b.id),
    // Only when it covers the salons on screen: the list may have been refreshed since.
    recommended.every((b) => seed?.slice(0, SHOWN).some((s) => s.id === b.id))
      ? seedPhotos
      : undefined,
  );

  return (
    <div dir={dirFor(lang)} className="min-h-dvh overflow-x-clip bg-background">
      <SiteHeader />

      <main>
        <section className="relative isolate -mt-20 overflow-hidden bg-(--hero) text-white">
          {/* Phones: a tight crop under the search. Desktop: the full scene. */}
          <picture>
            <source
              media="(min-width: 420px)"
              width={1720}
              height={720}
              type="image/avif"
              srcSet="/hero/tools-wide.avif"
            />
            <source
              media="(min-width: 420px)"
              width={1720}
              height={720}
              type="image/webp"
              srcSet="/hero/tools-wide.webp"
            />
            <source type="image/avif" srcSet="/hero/tools-tight.avif" />
            <img
              src="/hero/tools-tight.webp"
              alt=""
              width={840}
              height={600}
              fetchPriority="high"
              className="absolute inset-x-0 bottom-0 -z-10 h-auto w-full object-cover object-bottom min-[420px]:h-64 min-[420px]:object-right-bottom sm:h-auto xl:h-full xl:object-right rtl:-scale-x-100"
            />
          </picture>

          <div className="mx-auto flex max-w-7xl flex-col px-4 pb-60 pt-32 sm:px-6 sm:pb-72 xl:min-h-[39rem] 2xl:min-h-[44rem] xl:justify-center xl:pb-16 xl:pt-28">
            <h1 className="text-display max-w-[11ch] text-balance rtl:max-w-[14ch]">
              {t("hero_title")}
            </h1>
            <p className="mt-4 max-w-md text-pretty text-lg text-white/85">{t("hero_sub")}</p>
            <div className="mt-7 max-w-2xl xl:mt-10 xl:max-w-[38rem]">
              <SearchBar
                value={EMPTY_SELECTION}
                geo={geo}
                onSearch={(selection) =>
                  void navigate({
                    to: "/search",
                    search: {
                      ...DEFAULT_SEARCH,
                      ...servicePatch(selection.service),
                      ...locationPatch(selection.location),
                      sort: selection.location?.kind === "current" ? "nearest" : "best-match",
                    },
                  })
                }
              />
            </div>
          </div>
        </section>

        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <nav aria-label={t("explore_title")} className="pt-6 sm:pt-10">
            <ul className="grid grid-cols-4 gap-x-1 gap-y-3 md:grid-cols-8">
              {CATEGORIES.map((c) => (
                <li key={c.key}>
                  <Link
                    to="/search"
                    search={{ ...DEFAULT_SEARCH, category: c.category }}
                    className="group flex h-full flex-col items-center gap-1 rounded-3xl px-0.5 py-2 text-center"
                  >
                    <PropImage
                      name={c.prop}
                      eager
                      className="size-16 transition-transform duration-200 group-hover:-translate-y-1 sm:size-20 lg:size-24"
                    />
                    <span className="text-balance text-sm font-semibold leading-tight sm:text-base">
                      {t(`categories.${c.key}` as NamespaceKeyMap["marketplace"])}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </nav>

          <ul className="mt-6 grid gap-x-6 gap-y-2 rounded-3xl bg-secondary px-5 py-4 sm:grid-cols-3">
            {(
              [
                [Check, "trust_free"],
                [CalendarDays, "trust_time"],
                [CreditCard, "trust_pay"],
              ] as const
            ).map(([Icon, line]) => (
              <li key={line} className="flex items-center gap-3 font-semibold sm:justify-center">
                <Icon aria-hidden className="size-6 shrink-0 text-primary" />
                {t(line)}
              </li>
            ))}
          </ul>

          {(isLoading || isError || recommended.length > 0) && (
            <section className="pt-12 sm:pt-16">
              <SectionHeader
                title={t(near ? "nearby_title" : "recommended_title")}
                seeAllLabel={recommended.length > 0 ? t("see_all") : undefined}
              />
              {!near && recommended.length > 0 && geo.status !== "unsupported" && (
                <Button
                  variant="outline"
                  className="mt-3 rounded-full"
                  disabled={geo.status === "prompting"}
                  onClick={() => {
                    setAsked(true);
                    void geo.request();
                  }}
                >
                  {geo.status === "prompting" ? <Loader className="animate-spin" /> : <MapPin />}
                  {t("near_me_btn")}
                </Button>
              )}
              {asked && geo.status === "denied" && (
                <p role="status" className="mt-2 text-sm text-muted-foreground">
                  {t("location_blocked")}
                </p>
              )}
              {kinds.length > 1 && (
                <div
                  role="group"
                  aria-label={t("explore_title")}
                  className="scrollbar-hide -mx-4 mt-3 flex gap-2 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap sm:px-0"
                >
                  {[null, ...kinds].map((c) => (
                    <button
                      key={c?.key ?? "all"}
                      type="button"
                      aria-pressed={kind === (c?.category ?? null)}
                      onClick={() => setKind(c?.category ?? null)}
                      className="min-h-11 shrink-0 rounded-full border px-4 font-semibold aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
                    >
                      {c
                        ? t(`categories.${c.key}` as NamespaceKeyMap["marketplace"])
                        : t("kind_all")}
                    </button>
                  ))}
                </div>
              )}
              {isError && recommended.length === 0 ? (
                <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2" role="status">
                  <p className="text-muted-foreground">{t("recommended_unavailable")}</p>
                  <Button variant="outline" onClick={() => void refetch()}>
                    {t("try_again")}
                  </Button>
                </div>
              ) : (
                <div className="scrollbar-hide -mx-4 mt-5 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-x-5 sm:gap-y-9 sm:overflow-visible sm:px-0 lg:grid-cols-4">
                  {isLoading
                    ? Array.from({ length: 4 }, (_, i) => (
                        <div key={i} className="w-[78%] shrink-0 sm:w-auto">
                          <BusinessCardSkeleton />
                        </div>
                      ))
                    : recommended.map((b, i) => (
                        <div key={b.id} className="w-[78%] shrink-0 snap-start sm:w-auto">
                          <BusinessCard
                            business={b}
                            lang={lang}
                            images={galleries.imagesOf(b.id)}
                            nearest={i === 0 && b.km != null}
                            travel={{ km: b.km, drivingMinutes: null, walkingMinutes: null }}
                          />
                        </div>
                      ))}
                </div>
              )}
            </section>
          )}

          {rows.map((row) => (
            <section key={row.title} className="pt-12 sm:pt-16">
              <SectionHeader
                title={row.title}
                seeAllLabel={row.search && t("see_all")}
                search={row.search}
              />
              <div className="scrollbar-hide -mx-4 mt-5 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pb-1 sm:-mx-6 sm:scroll-px-6 sm:px-6">
                {row.salons.map((b) => (
                  <div key={b.id} className="w-[62%] shrink-0 snap-start sm:w-64">
                    <BusinessCard
                      business={b}
                      lang={lang}
                      images={undefined}
                      travel={{ km: b.km, drivingMinutes: null, walkingMinutes: null }}
                    />
                  </div>
                ))}
              </div>
            </section>
          ))}

          {areas.length > 2 && (
            <section className="pt-12 sm:pt-16">
              <h2 className="text-h2 text-balance">{t("areas_title")}</h2>
              <ul className="scrollbar-hide -mx-4 mt-5 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0 lg:grid-cols-6">
                {areas.map((area) => (
                  <li key={area.name} className="w-40 shrink-0 snap-start sm:w-auto">
                    <Link
                      to="/search"
                      search={{ ...DEFAULT_SEARCH, state: area.state, city: area.name }}
                      className="group relative flex aspect-[4/5] flex-col justify-end overflow-hidden rounded-3xl bg-(--hero) p-4 text-white"
                    >
                      <img
                        src={area.image}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="absolute inset-0 size-full object-cover transition-transform duration-300 group-hover:scale-105"
                      />
                      <span
                        aria-hidden
                        className="absolute inset-0 bg-linear-to-t from-black/80 via-black/20 to-transparent"
                      />
                      <span className="relative text-lg font-semibold leading-tight">
                        {lang === "ar" ? area.nameAr : area.name}
                      </span>
                      <span className="relative text-sm text-white/90">
                        {area.count === 1 ? t("areas_one") : t("areas_many", { v1: area.count })}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <div className="pt-14 sm:pt-20">
            <ThreeSteps
              title={t("how_title")}
              steps={[
                { prop: "chair", title: t("how_1"), text: t("how_1_sub") },
                { prop: "calendar", title: t("how_2"), text: t("how_2_sub") },
                { prop: "celebrate", title: t("how_3"), text: t("how_3_sub") },
              ]}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 pb-14 pt-12 sm:pt-16 md:grid-cols-5 md:gap-5 lg:pb-20">
            <section className="relative flex flex-col items-start justify-end overflow-hidden rounded-4xl bg-pink-soft p-6 pt-40 sm:p-8 sm:pt-48 md:col-span-3 lg:min-h-80 lg:pt-8">
              <PropImage
                name="map"
                className="absolute -top-2 end-2 size-36 sm:size-48 lg:end-8 lg:top-6 lg:size-64"
              />
              <h2 className="text-h2 max-w-[14ch] text-balance">{t("map_panel_title")}</h2>
              <p className="mt-2 max-w-xs text-pretty text-foreground/80">{t("map_panel_sub")}</p>
              <Button asChild size="lg" className="mt-5">
                <Link to="/search" search={{ ...DEFAULT_SEARCH, map: true }}>
                  {t("map_panel_cta")}
                </Link>
              </Button>
            </section>
            <section className="relative flex flex-col items-start justify-end overflow-hidden rounded-4xl bg-primary p-6 text-primary-foreground pt-40 sm:p-8 sm:pt-48 md:col-span-2">
              <PropImage
                name="shop"
                className="absolute -top-1 end-1 size-36 lg:end-4 lg:top-2 lg:size-44"
              />
              <h2 className="text-h2 max-w-[12ch] text-balance">{t("professional_title")}</h2>
              <p className="mt-2 max-w-xs text-pretty">{t("professional_sub")}</p>
              <Button asChild variant="lime" size="lg" className="mt-5">
                <Link to="/business">{t("professional_cta")}</Link>
              </Button>
            </section>
          </div>

          <div className="pb-16 lg:pb-24">
            <Questions
              title={t("faq_title")}
              items={(["free", "pay", "cancel", "sure"] as const).map((q) => [
                t(`faq_${q}`),
                t(`faq_${q}_a`),
              ])}
            />
          </div>
        </div>
      </main>

      <Footer />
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
