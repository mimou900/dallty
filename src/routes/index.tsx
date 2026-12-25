import type { ReactNode } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";

import { BottomNav } from "@/components/shared/bottom-nav";
import { Loader } from "@/components/icons";
import { BusinessCard, BusinessCardSkeleton } from "@/features/business/components/business-card";
import { Footer } from "@/components/shared/footer/footer";
import { PropImage, WILAYA_PROPS, type PropName } from "@/components/shared/prop-image";
import { EMPTY_SELECTION, SearchBar } from "@/features/search/components/search-bar";
import { Questions } from "@/components/shared/questions";
import { SectionHeader } from "@/components/shared/section-header";
import { ThreeSteps } from "@/components/shared/three-steps";
import { SiteHeader } from "@/components/shared/site-nav";
import { Button } from "@/components/ui/button";
import { mapSearchRowToLiveBusiness } from "@/features/business/use-live-businesses";
import {
  fetchBusinessGalleries,
  useBusinessGalleries,
  type GalleryImage,
} from "@/features/business/use-business-galleries";
import { PlaceBar } from "@/features/search/components/place-bar";
import { placeName } from "@/features/search/components/location-picker-sheet";
import { useHomeSalons, type HomeSalons } from "@/features/search/use-home-salons";
import { useUserLocation } from "@/features/search/use-user-location";
import { wilayaOf } from "@/features/search/wilaya-places";
import { cn } from "@/lib/utils";
import { dirFor, useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { homeSalons } from "@/features/search/api/marketplace-search.functions";
import { DEFAULT_SEARCH, locationPatch, servicePatch } from "@/features/search/search-params";
import { picture } from "@/lib/pictures";

export const Route = createFileRoute("/")({
  // A same-session revisit is instant.
  staleTime: 2 * 60 * 1000,
  // Fetched while the page is made, for the place this visitor is known by. A failure falls back
  // to the client fetch and its own error state.
  loader: async (): Promise<{
    first: HomeSalons | null;
    galleries?: Record<string, GalleryImage[]>;
  }> => {
    try {
      const first = await homeSalons({ data: {} });
      // Without the photos the page still shows, and asks for them itself.
      const galleries = await fetchBusinessGalleries(first.salons.map((b) => b.id)).catch(
        () => undefined,
      );
      return { first, galleries };
    } catch {
      return { first: null };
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
  const { first, galleries: seedPhotos } = Route.useLoaderData();
  const { data, isLoading, isError, refetch, choose } = useHomeSalons(geo, first);

  const salons = (data?.salons ?? []).map((row) => ({
    ...mapSearchRowToLiveBusiness(row),
    km: row.distance_km,
  }));
  const galleries = useBusinessGalleries(
    salons.map((b) => b.id),
    // Only when it covers the salons on screen: they change with the place.
    salons.every((b) => first?.salons.some((s) => s.id === b.id)) ? seedPhotos : undefined,
  );

  const nameOf = (n: number) => placeName(wilayaOf(n), lang);
  const around = data?.place.source === "position";
  const sure = around || data?.place.source === "chosen";
  const here = data && data.place.source !== "unknown" ? nameOf(data.place.wilaya) : undefined;
  const stateOf = (n: number) => ({ ...DEFAULT_SEARCH, state: wilayaOf(n).en });
  const seeAll = around && data?.here ? DEFAULT_SEARCH : data && stateOf(data.from);

  // Those with salons first, then the big ones that are coming.
  const busy = data?.wilayas ?? [];
  const wilayas = [
    ...busy.slice(0, 8),
    ...Object.keys(WILAYA_PROPS)
      .map(Number)
      .filter((n) => !busy.some((w) => w.wilaya === n))
      .map((n) => ({ wilaya: n, salons: 0 })),
  ];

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
              srcSet={picture("/hero/tools-wide.avif")}
            />
            <source
              media="(min-width: 420px)"
              width={1720}
              height={720}
              type="image/webp"
              srcSet={picture("/hero/tools-wide.webp")}
            />
            <source type="image/avif" srcSet={picture("/hero/tools-tight.avif")} />
            <img
              src={picture("/hero/tools-tight.webp")}
              alt=""
              width={840}
              height={600}
              fetchPriority="high"
              className="absolute inset-x-0 bottom-0 -z-10 h-auto w-full object-cover object-bottom min-[420px]:h-64 min-[420px]:object-right-bottom sm:h-auto xl:h-full xl:object-right rtl:-scale-x-100"
            />
          </picture>

          <div className="mx-auto flex max-w-7xl flex-col px-4 pb-52 pt-28 sm:px-6 sm:pb-72 xl:min-h-[39rem] 2xl:min-h-[44rem] xl:justify-center xl:pb-16 xl:pt-28">
            <h1 className="text-display max-w-[14ch] text-balance">
              {sure && !around && here ? t("home_title", { v1: here }) : t("hero_title")}
            </h1>
            <p className="mt-4 max-w-md text-pretty text-lg text-white/85">{t("hero_sub")}</p>
            <div className="mt-7 max-w-2xl xl:mt-10 xl:max-w-[38rem]">
              <SearchBar
                value={EMPTY_SELECTION}
                geo={geo}
                here={around ? t("place_around") : here}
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
          {data && (
            <div className="pt-6 sm:pt-10">
              <PlaceBar
                wilaya={data.place.wilaya}
                sure={sure}
                known={data.place.source !== "unknown"}
                around={around}
                geo={geo}
                onChoose={choose}
              />
            </div>
          )}

          <nav aria-label={t("explore_title")} className="pt-5 sm:pt-8">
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

          <section className="pt-10 sm:pt-14" aria-busy={isLoading}>
            {data?.tooMany ? (
              <Notice
                prop="lock"
                title={t("too_many_title")}
                text={t("too_many_sub")}
                action={
                  first && (
                    <Button onClick={() => choose(first.place.wilaya)}>{t("too_many_back")}</Button>
                  )
                }
              />
            ) : isError && !salons.length ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2" role="status">
                <p className="text-muted-foreground">{t("recommended_unavailable")}</p>
                <Button variant="outline" onClick={() => void refetch()}>
                  {t("try_again")}
                </Button>
              </div>
            ) : (
              <>
                {data && !data.here && data.place.source !== "unknown" && (
                  <div className="mb-8">
                    <Notice
                      prop="opening"
                      title={around ? t("near_none") : t("place_none", { v1: here ?? "" })}
                      text={t("place_none_sub", { v1: nameOf(data.from) })}
                    />
                  </div>
                )}
                <SectionHeader
                  title={
                    around && data.here
                      ? t("nearby_title")
                      : data
                        ? t("salons_in", { v1: nameOf(data.from) })
                        : t("recommended_title")
                  }
                  seeAllLabel={salons.length ? t("see_all") : undefined}
                  search={seeAll}
                />
                <div className="scrollbar-hide -mx-4 mt-5 flex snap-x snap-mandatory scroll-px-4 gap-4 overflow-x-auto px-4 pb-1 sm:mx-0 sm:grid sm:grid-cols-2 sm:gap-x-5 sm:gap-y-9 sm:overflow-visible sm:px-0 lg:grid-cols-4">
                  {isLoading
                    ? Array.from({ length: 4 }, (_, i) => (
                        <div key={i} className="w-[78%] shrink-0 sm:w-auto">
                          <BusinessCardSkeleton />
                        </div>
                      ))
                    : salons.map((b, i) => (
                        <div key={b.id} className="w-[78%] shrink-0 snap-start sm:w-auto">
                          <BusinessCard
                            business={b}
                            lang={lang}
                            images={galleries.imagesOf(b.id)}
                            nearest={around && i === 0}
                            travel={
                              around
                                ? { km: b.km, drivingMinutes: null, walkingMinutes: null }
                                : undefined
                            }
                          />
                        </div>
                      ))}
                </div>
              </>
            )}
          </section>

          <section className="pt-14 sm:pt-20">
            <h2 className="text-h1 text-balance">{t("wilayas_title")}</h2>
            <ul className="scrollbar-hide -mx-4 mt-5 flex snap-x scroll-px-4 gap-3 overflow-x-auto px-4 sm:mx-0 sm:grid sm:grid-cols-3 sm:gap-4 sm:px-0 lg:grid-cols-5">
              {wilayas.map(({ wilaya, salons: count }, i) => {
                const inside = (
                  <>
                    <PropImage
                      name={WILAYA_PROPS[wilaya] ?? "map"}
                      className="mx-auto size-28 transition-transform duration-200 group-hover:-translate-y-1 sm:size-40"
                    />
                    <span className="mt-3 block text-lg font-semibold leading-tight">
                      {nameOf(wilaya)}
                    </span>
                    <span className="block text-muted-foreground">
                      {count === 0
                        ? t("wilayas_soon")
                        : count === 1
                          ? t("areas_one")
                          : t("areas_many", { v1: count })}
                    </span>
                  </>
                );
                return (
                  <li
                    key={wilaya}
                    // Ten places in two rows of five: the first one is wide.
                    className={cn(
                      "w-40 shrink-0 snap-start sm:w-auto",
                      i === 0 && wilayas.length === 9 && "lg:col-span-2",
                    )}
                  >
                    {count ? (
                      <Link
                        to="/search"
                        search={stateOf(wilaya)}
                        className="group block h-full rounded-4xl bg-pink-soft p-4 text-foreground"
                      >
                        {inside}
                      </Link>
                    ) : (
                      <div className="h-full rounded-4xl bg-secondary p-4">{inside}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>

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
              <h2 className="text-h2 max-w-[14ch] text-balance">{t("around_title")}</h2>
              <p className="mt-2 max-w-xs text-pretty text-foreground/80">
                {t(around ? "around_sub" : "around_ask")}
              </p>
              {around ? (
                <Button asChild size="lg" className="mt-5">
                  <Link to="/search" search={{ ...DEFAULT_SEARCH, map: true }}>
                    {t("map_panel_cta")}
                  </Link>
                </Button>
              ) : (
                <Button
                  size="lg"
                  className="mt-5"
                  disabled={geo.status === "prompting"}
                  onClick={() => void geo.request()}
                >
                  {geo.status === "prompting" && <Loader className="animate-spin" />}
                  {t("place_mine")}
                </Button>
              )}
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

/** Something to know before the salons, with its object. */
function Notice({
  prop,
  title,
  text,
  action,
}: {
  prop: PropName;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-4 rounded-4xl bg-secondary p-4 sm:gap-7 sm:p-6">
      <PropImage name={prop} className="size-24 sm:size-32" />
      <div>
        <h2 className="text-h2 text-balance">{title}</h2>
        <p className="mt-1 text-pretty text-muted-foreground sm:text-lg">{text}</p>
        {action && <div className="mt-3">{action}</div>}
      </div>
    </div>
  );
}
