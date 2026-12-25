import { useEffect, useMemo, useRef, useState, Suspense, type ReactNode } from "react";
import { lazyMap } from "@/lib/lazy-map";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Clock,
  List,
  Loader,
  Man,
  Map as MapIcon,
  MapPin,
  Sliders,
  Star,
  Tag,
  Users,
  Woman,
  X,
} from "@/components/icons";

import { BottomNav } from "@/components/shared/bottom-nav";
import {
  BusinessCard,
  BusinessCardSkeleton,
  type TravelInfo,
} from "@/features/business/components/business-card";
import { PropImage, propForCategory } from "@/components/shared/prop-image";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterDrawer, type FilterState } from "@/features/search/components/filter-drawer";
import { ProfessionalCard } from "@/features/search/components/professional-card";
import { SearchBar, type SearchSelection } from "@/features/search/components/search-bar";
import { SiteHeader } from "@/components/shared/site-nav";
import { Button } from "@/components/ui/button";
import { useBusinessFilterExtras } from "@/features/search/use-business-filter-extras";
import { categorySuits, receives } from "@/features/business/audience";
import {
  fetchBusinessGalleries,
  useBusinessGalleries,
} from "@/features/business/use-business-galleries";
import { useBreakpoint } from "@/hooks/use-breakpoint";
import { useSearchResults } from "@/features/search/use-search-results";
import { haversineKm } from "@/features/search/distance";
import { placeName } from "@/features/search/components/location-picker-sheet";
import { inAlgeria, wilayaNumber, wilayaOf } from "@/features/search/wilaya-places";
import { useUserLocation } from "@/features/search/use-user-location";
import { inCommune, provinceOfCity, provincesFor } from "@/features/search/arab-cities";
import { getTravelTimes } from "@/features/search/api/geo.functions";
import { dirFor, useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { searchBusinesses } from "@/features/search/api/marketplace-search.functions";
import { searchProfessionals } from "@/features/search/api/professional-search.functions";
import { categoryName, getDefaultCountry, useCategories } from "@/lib/reference-data";
import { DEFAULT_SEARCH, locationPatch, servicePatch } from "@/features/search/search-params";

const ResultsMap = lazyMap(() => import("@/features/search/components/results-map"));

type SearchMode = "establishments" | "professionals";

type SearchParams = {
  service: string;
  category: string;
  state: string;
  city: string;
  type: string;
  mode: SearchMode;
  date: string;
  /** Only read from old links; no control writes it any more. */
  period: "" | "morning" | "afternoon" | "evening";
  sort: "best-match" | "nearest" | "top-rated";
  price: "" | "$" | "$$" | "$$$";
  gender: "all" | "women" | "men";
  amenities: string;
  offers: boolean;
  map: boolean;
};

const SORT_TO_RPC = {
  "best-match": "relevance",
  nearest: "distance",
  "top-rated": "rating",
} as const;
const PRICE_RANK: Record<string, number> = { $: 1, $$: 2, $$$: 3, $$$$: 4 };

export const Route = createFileRoute("/search")({
  validateSearch: (search: Record<string, unknown>): SearchParams => ({
    service: typeof search.service === "string" ? search.service : "",
    category: typeof search.category === "string" ? search.category : "",
    // Country is deliberately NOT a URL param — it's not a customer search
    // choice, it's the marketplace boundary. Resolved server-appropriately
    // below (`country` const) instead of trusted from the client, so
    // `?country=XX` in a hand-crafted URL has zero effect (brief §4/§25/§41).
    state: typeof search.state === "string" ? search.state : "",
    city: typeof search.city === "string" ? search.city : "",
    type: typeof search.type === "string" ? search.type : "",
    mode: search.mode === "professionals" ? "professionals" : "establishments",
    date: typeof search.date === "string" ? search.date : "",
    period:
      search.period === "morning" || search.period === "afternoon" || search.period === "evening"
        ? search.period
        : "",
    sort:
      search.sort === "nearest" || search.sort === "top-rated" || search.sort === "best-match"
        ? search.sort
        : "best-match",
    price:
      search.price === "$" || search.price === "$$" || search.price === "$$$" ? search.price : "",
    gender: search.gender === "women" || search.gender === "men" ? search.gender : "all",
    amenities: typeof search.amenities === "string" ? search.amenities : "",
    offers: search.offers === true || search.offers === "true",
    map: search.map === true || search.map === "true",
  }),
  loaderDeps: ({ search }) => search,
  // The first visit gets its salons with the page itself. After that the list fetches on
  // its own, so changing a filter never waits for a page load.
  loader: async ({ deps }) => {
    if (typeof window !== "undefined" || deps.mode !== "establishments") return null;
    try {
      const first = await searchBusinesses({
        data: {
          countryCode: getDefaultCountry().iso_code,
          query: deps.service || undefined,
          category: deps.category || undefined,
          wilaya: wilayaNumber(deps.state || deps.city) ?? undefined,
          sort: SORT_TO_RPC[deps.sort],
          limit: 16,
        },
      });
      // Their photos come with the page, so a slow phone does not wait for the code to ask them.
      const photos = await fetchBusinessGalleries(first.results.map((b) => b.id)).catch(
        () => undefined,
      );
      return { first, photos };
    } catch {
      return null; // the page fetches again and shows its own error
    }
  },
  head: () => ({
    meta: [
      { title: "Find a salon near you | Dallty" },
      {
        name: "description",
        content:
          "Browse salons, barbers, nail studios and spas in Algeria by service and wilaya, on a list or a map.",
      },
    ],
  }),
  component: SearchPage,
});

function todayISO() {
  // Local calendar day: toISOString() would give yesterday just after midnight.
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function SearchPage() {
  const params = Route.useSearch();
  const navigate = useNavigate({ from: "/search" });
  const { lang } = useLocale();
  const { t } = useTranslation(["marketplace", "common"]);
  const [filterOpen, setFilterOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const isDesktop = useBreakpoint() === "desktop";
  const country = getDefaultCountry().iso_code;

  const geo = useUserLocation();
  const fetchTravel = useServerFn(getTravelTimes);
  const searchProfessionalsFn = useServerFn(searchProfessionals);
  const categories = useCategories();

  function update(patch: Partial<SearchParams>) {
    void navigate({ search: (prev: SearchParams) => ({ ...prev, ...patch }), replace: true });
  }

  /** Women or men. A category of the other side would leave an empty page, so it goes. */
  function chooseWho(gender: SearchParams["gender"]) {
    update({ gender, category: categorySuits(params.category, gender) ? params.category : "" });
  }

  // The URL is the source of truth; the search bar just shows it.
  const selection = useMemo<SearchSelection>(() => {
    const category = categories.data?.find((c) => c.default_name === params.category);
    const wilaya = provincesFor("DZ").find((w) => w.en === provinceOfCity("DZ", params.state));
    const commune = wilaya?.cities.find((c) => c.en === params.city);
    return {
      service: params.service
        ? { kind: "query", value: params.service }
        : params.category
          ? {
              kind: "category",
              value: params.category,
              label: category ? categoryName(category, lang) : params.category,
            }
          : null,
      location:
        params.state || params.city
          ? {
              kind: "place",
              wilaya: wilaya?.en ?? params.state,
              wilayaAr: wilaya?.ar ?? params.state,
              commune: params.city,
              communeAr: commune?.ar ?? params.city,
            }
          : params.sort === "nearest" && geo.coords
            ? { kind: "current" }
            : null,
    };
  }, [
    params.service,
    params.category,
    params.state,
    params.city,
    params.sort,
    categories.data,
    geo.coords,
    lang,
  ]);

  function applySearch(next: SearchSelection) {
    const nearMe = next.location?.kind === "current";
    update({
      ...servicePatch(next.service),
      ...locationPatch(next.location),
      sort: nearMe ? "nearest" : params.sort === "nearest" ? "best-match" : params.sort,
    });
  }

  const amenitiesList = useMemo(
    () => (params.amenities ? params.amenities.split(",").filter(Boolean) : []),
    [params.amenities],
  );

  const filterState: FilterState = {
    sort: params.sort,
    price: params.price,
    gender: params.gender,
    amenities: amenitiesList,
    offers: params.offers,
    shopType: params.type,
  };

  function applyFilters(next: FilterState) {
    update({
      sort: next.sort,
      price: next.price,
      gender: next.gender,
      category: categorySuits(params.category, next.gender) ? params.category : "",
      amenities: next.amenities.join(","),
      offers: next.offers,
      type: next.shopType,
    });
    setFilterOpen(false);
  }

  // Where: the place they chose, else around them, else the wilaya the server knows them by.
  const me = geo.coords && inAlgeria(geo.coords) ? geo.coords : null;
  // Never a map without their own position, and never beyond 40 km around it.
  const isMapView = params.mode === "establishments" && params.map && me !== null;
  const chosen = wilayaNumber(params.state || params.city) ?? undefined;
  const near = me && (isMapView || params.sort === "nearest" || !chosen) ? me : undefined;
  const where = { near, wilaya: near ? undefined : chosen };

  // The one date filter the data can honestly answer across salons: open now.
  const wantsOpenNow = params.date === todayISO() && params.period === "";

  const loaded = Route.useLoaderData();
  const results = useSearchResults({
    countryCode: country,
    query: params.service || undefined,
    category: params.category || undefined,
    ...where,
    sort: SORT_TO_RPC[params.sort],
    who: params.gender,
    pageSize: 16,
    firstPage: loaded?.first ?? null,
  });

  const professionalsQuery = useQuery({
    queryKey: ["professionals-search", country, params.service, params.sort, where],
    enabled: params.mode === "professionals",
    queryFn: () =>
      searchProfessionalsFn({
        data: {
          countryCode: country,
          query: params.service || undefined,
          ...where,
          sort: SORT_TO_RPC[params.sort],
          limit: 30,
        },
      }),
  });

  // Client-side layer for everything the RPC can't filter server-side —
  // shop type, wilaya (region_id is always null in production, confirmed
  // during planning), price tier, women or men, amenities, active offers, and
  // "open now" — same honest layering `/search` already used before this
  // redesign for type/instant/open.
  const filteredBusinesses = useMemo(() => {
    let list = results.businesses.filter((b) => receives(b.audience, params.gender));
    if (params.city && !near)
      list = list.filter((b) => inCommune({ area: b.en.area, city: b.city }, params.city));
    if (params.type) {
      const kw = params.type.toLowerCase();
      list = list.filter((b) => b.businessType.toLowerCase().includes(kw));
    }
    if (wantsOpenNow) list = list.filter((b) => b.open);
    if (params.price) {
      const max = PRICE_RANK[params.price] ?? 4;
      list = list.filter((b) => (PRICE_RANK[b.price] ?? 2) <= max);
    }
    return list;
  }, [
    results.businesses,
    params.gender,
    params.city,
    near,
    params.type,
    params.price,
    wantsOpenNow,
  ]);

  const visibleIds = useMemo(() => filteredBusinesses.map((b) => b.id), [filteredBusinesses]);
  const galleries = useBusinessGalleries(
    visibleIds,
    // Only when it covers the salons on screen: they change with the search.
    visibleIds.every((id) => loaded?.first.results.some((b) => b.id === id))
      ? loaded?.photos
      : undefined,
  );
  const extras = useBusinessFilterExtras(visibleIds);

  const finalBusinesses = useMemo(() => {
    if (!extras.data) return filteredBusinesses;
    return filteredBusinesses.filter((b) => {
      const amenities = extras.data!.amenitiesByBusiness.get(b.id) ?? [];
      if (amenitiesList.some((a) => !amenities.includes(a))) return false;
      if (params.offers && !extras.data!.hasOfferByBusiness.has(b.id)) return false;
      return true;
    });
  }, [filteredBusinesses, extras.data, amenitiesList, params.offers]);

  // Travel times only once the visitor granted location access — same
  // pattern as before this redesign.
  const nearestIds = useMemo(
    () =>
      geo.coords
        ? finalBusinesses
            .filter((b) => b.lat != null && b.lng != null)
            .slice(0, 20)
            .map((b) => ({ id: b.id, lat: b.lat as number, lng: b.lng as number }))
        : [],
    [finalBusinesses, geo.coords],
  );
  const travelQuery = useQuery({
    queryKey: [
      "travel-times",
      geo.coords?.lat.toFixed(3),
      geo.coords?.lng.toFixed(3),
      nearestIds.map((n) => n.id).join(","),
    ],
    enabled: Boolean(geo.coords) && nearestIds.length > 0,
    staleTime: 1000 * 60 * 10,
    retry: false,
    queryFn: () => fetchTravel({ data: { origin: geo.coords!, destinations: nearestIds } }),
  });
  const travelMap = useMemo(() => {
    const map = new Map<string, TravelInfo>();
    for (const b of finalBusinesses) {
      if (!geo.coords || b.lat == null || b.lng == null) continue;
      const hit = (travelQuery.data ?? []).find((r) => r.id === b.id);
      map.set(b.id, {
        km:
          hit?.distanceMeters != null
            ? hit.distanceMeters / 1000
            : haversineKm(geo.coords, { lat: b.lat, lng: b.lng }),
        drivingMinutes: hit?.drivingSeconds != null ? Math.round(hit.drivingSeconds / 60) : null,
        walkingMinutes: hit?.walkingSeconds != null ? Math.round(hit.walkingSeconds / 60) : null,
      });
    }
    return map;
  }, [finalBusinesses, travelQuery.data, geo.coords]);

  // Sorting by distance needs a position. This only runs after someone chose it.
  useEffect(() => {
    if (
      params.sort === "nearest" &&
      !geo.coords &&
      geo.status !== "prompting" &&
      geo.status !== "denied"
    ) {
      void geo.request(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.sort]);

  // A map is about where you are, so opening it asks, once. Whoever said no before is not asked
  // again: the map offers it instead.
  const askedOnMap = useRef(false);
  useEffect(() => {
    if (!params.map || params.mode !== "establishments" || askedOnMap.current) return;
    askedOnMap.current = true;
    if (!geo.coords) void geo.request(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.map, params.mode]);

  // Infinite loading sentinel.
  const sentinelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || params.mode !== "establishments") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && results.hasNextPage && !results.isFetchingNextPage) {
          void results.fetchNextPage();
        }
      },
      { rootMargin: "600px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params.mode, results.hasNextPage, results.isFetchingNextPage]);

  // The map has no end to scroll to, and a town is filtered here, page by page: both need the
  // rest of the salons straight away, up to a sensible number.
  const wantsAll = isMapView || Boolean(params.city);
  useEffect(() => {
    if (!wantsAll || params.mode !== "establishments") return;
    if (!results.hasNextPage || results.isFetchingNextPage || results.isError) return;
    if (results.businesses.length < 200) void results.fetchNextPage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    wantsAll,
    params.mode,
    results.hasNextPage,
    results.isFetchingNextPage,
    results.isError,
    results.businesses.length,
  ]);

  const nearestId = finalBusinesses.reduce<{ id: string; km: number } | null>((best, b) => {
    const km = travelMap.get(b.id)?.km;
    return km != null && (!best || km < best.km) ? { id: b.id, km } : best;
  }, null)?.id;

  const activeFilterCount =
    (params.sort !== "best-match" ? 1 : 0) +
    (params.price ? 1 : 0) +
    (params.gender !== "all" ? 1 : 0) +
    (params.type ? 1 : 0) +
    amenitiesList.length +
    (params.offers ? 1 : 0);

  // Only salons whose exact place is known get a pin: a guessed one would send people away.
  const mapPins = finalBusinesses.map((b) => ({
    id: b.id,
    slug: b.slug,
    lat: b.lat,
    lng: b.lng,
    en: b.en,
    ar: b.ar,
    image: galleries.photoOf(b.id, b.image),
    rating: b.rating,
    reviews: b.reviews,
    category: b.category,
    open: b.open,
    distanceKm: travelMap.get(b.id)?.km ?? null,
  }));

  const shownCategories = categories.data?.filter((c) =>
    categorySuits(c.default_name, params.gender),
  );

  // Arriving with a category from the homepage: bring it into view in its row.
  const categoryRow = useRef<HTMLUListElement>(null);
  const categoriesReady = Boolean(categories.data?.length);
  useEffect(() => {
    if (!params.category || !categoriesReady) return;
    categoryRow.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [params.category, categoriesReady]);

  const locating = params.sort === "nearest" && geo.status === "prompting";
  const places = params.mode === "establishments";
  // Nothing left of this page after the filters, but more to come: still looking, not empty.
  const loading = places
    ? results.isLoading || (finalBusinesses.length === 0 && results.hasNextPage)
    : professionalsQuery.isLoading;
  const failed = places
    ? results.isError && finalBusinesses.length === 0
    : professionalsQuery.isError;
  const professionals = (professionalsQuery.data?.results ?? []).filter(
    (p) =>
      receives(p.audience, params.gender) && (!params.city || near || inCommune(p, params.city)),
  );
  const isEmpty = !loading && !failed && (places ? finalBusinesses : professionals).length === 0;

  /** Nothing chosen but the place: then there really is no salon there. */
  const bare = !activeFilterCount && !params.service && !params.category && !params.city;
  const placeLabel = near
    ? t("place_around")
    : results.place && placeName(wilayaOf(results.place.wilaya), lang);

  /** The map is only ever around them, so it opens once we know where that is. */
  async function toggleMap() {
    if (isMapView) return update({ map: false });
    if (me || (await geo.request())) update({ map: true });
  }

  function selectOnMap(id: string | null) {
    setSelectedId(id);
    if (id && isDesktop) {
      document
        .getElementById(`salon-${id}`)
        ?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }

  const map = me && (
    <Suspense
      fallback={
        <div className="grid size-full place-items-center bg-primary-surface lg:rounded-4xl">
          <Loader className="size-6 animate-spin text-foreground" />
        </div>
      }
    >
      <ResultsMap
        businesses={mapPins}
        lang={lang}
        userLocation={me}
        selectedId={selectedId}
        onSelect={selectOnMap}
        onLocate={() => geo.request()}
        locating={geo.status === "prompting"}
        searchKey={[params.service, params.category].join("|")}
      />
    </Suspense>
  );

  const grid = `grid gap-x-5 gap-y-8 sm:grid-cols-2 ${
    isMapView ? "xl:grid-cols-2 lg:grid-cols-1" : "lg:grid-cols-3 xl:grid-cols-4"
  }`;

  const list = failed ? (
    <EmptyState
      prop="error"
      title={t("recommended_unavailable")}
      action={
        <Button onClick={() => void (places ? results.refetch() : professionalsQuery.refetch())}>
          {t("try_again")}
        </Button>
      }
    />
  ) : places && results.tooMany ? (
    <EmptyState
      prop="lock"
      title={t("too_many_title")}
      subtitle={t("too_many_sub")}
      action={<Button onClick={() => update({ state: "", city: "" })}>{t("too_many_back")}</Button>}
    />
  ) : isEmpty ? (
    <EmptyState
      prop="no-results"
      title={
        near
          ? t("near_none")
          : bare && placeLabel
            ? t("place_none", { v1: placeLabel })
            : t("no_shops_match")
      }
      subtitle={bare ? undefined : t("try_different_filters")}
      action={
        <Button
          variant="lime"
          onClick={() => update({ ...DEFAULT_SEARCH, mode: params.mode, map: params.map })}
        >
          {t("clear_all_filters")}
        </Button>
      }
    />
  ) : (
    <div className={grid} aria-busy={loading}>
      {loading
        ? Array.from({ length: 8 }, (_, i) => <BusinessCardSkeleton key={i} />)
        : places
          ? finalBusinesses.map((b, i) => (
              <div key={b.id} id={`salon-${b.id}`} className="scroll-mt-28">
                <BusinessCard
                  business={b}
                  lang={lang}
                  images={galleries.imagesOf(b.id)}
                  offer={extras.data?.hasOfferByBusiness.has(b.id)}
                  travel={travelMap.get(b.id)}
                  priority={i === 0}
                  highlighted={isMapView && b.id === selectedId}
                  nearest={b.id === nearestId}
                />
              </div>
            ))
          : professionals.map((p) => (
              <ProfessionalCard
                key={p.id}
                professional={p}
                lang={lang}
                currency={getDefaultCountry().currency_code}
                distanceKm={
                  geo.coords && p.latitude != null && p.longitude != null
                    ? haversineKm(geo.coords, { lat: p.latitude, lng: p.longitude })
                    : null
                }
              />
            ))}
    </div>
  );

  const phoneMap = isMapView && !isDesktop;

  return (
    <div dir={dirFor(lang)} className="min-h-dvh bg-background">
      {phoneMap && <div className="fixed inset-0 z-0">{map}</div>}

      <SiteHeader>
        <div className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1">
            <SearchBar
              variant="compact"
              value={selection}
              geo={geo}
              here={placeLabel}
              onSearch={applySearch}
            />
          </div>
          <button
            type="button"
            onClick={() => setFilterOpen(true)}
            aria-label={
              activeFilterCount
                ? `${t("filters_title")} (${activeFilterCount})`
                : t("filters_title")
            }
            className="relative grid size-12 shrink-0 place-items-center rounded-full border bg-card transition-colors hover:border-primary/50"
          >
            <Sliders aria-hidden className="size-5" />
            {activeFilterCount > 0 && (
              <span
                aria-hidden
                className="absolute -end-0.5 -top-0.5 grid size-5 place-items-center rounded-full bg-foreground text-xs font-bold text-background"
              >
                {activeFilterCount}
              </span>
            )}
          </button>
        </div>
      </SiteHeader>

      <main className={`mx-auto max-w-7xl px-4 sm:px-6 ${phoneMap ? "" : "pb-nav-safe lg:pb-12"}`}>
        <h1 className="sr-only">{t("search_prompt")}</h1>
        {/* Two slim rows, so the salons start right away: where and how, then what. */}
        <div
          className={`scrollbar-hide relative -mx-4 flex items-center gap-1.5 overflow-x-auto px-4 pb-1 pt-1.5 sm:-mx-6 sm:px-6 ${
            phoneMap ? "w-fit max-w-dvw" : ""
          }`}
        >
          {places && (
            <>
              <Chip
                active={params.sort === "nearest"}
                onClick={() =>
                  update({ sort: params.sort === "nearest" ? "best-match" : "nearest" })
                }
              >
                {locating ? (
                  <Loader aria-hidden className="size-4 animate-spin" />
                ) : (
                  <MapPin aria-hidden className="size-4" />
                )}
                {t("sort_nearest")}
              </Chip>
              <Chip
                active={wantsOpenNow}
                onClick={() => update({ date: wantsOpenNow ? "" : todayISO(), period: "" })}
              >
                <Clock aria-hidden className="size-4" />
                {t("open")}
              </Chip>
            </>
          )}
          {(
            [
              ["women", Woman],
              ["men", Man],
            ] as const
          ).map(([side, Sign]) => (
            <Chip
              key={side}
              active={params.gender === side}
              onClick={() => chooseWho(params.gender === side ? "all" : side)}
            >
              <Sign aria-hidden className="size-4.5" />
              {t(`who_${side}`)}
            </Chip>
          ))}
          {places && (
            <>
              <Chip
                active={params.sort === "top-rated"}
                onClick={() =>
                  update({ sort: params.sort === "top-rated" ? "best-match" : "top-rated" })
                }
              >
                <Star aria-hidden weight="fill" className="size-4 text-gold" />
                {t("sort_top_rated")}
              </Chip>
              <Chip active={params.offers} onClick={() => update({ offers: !params.offers })}>
                <Tag aria-hidden className="size-4 text-pink-strong" />
                {t("filter_has_offers")}
              </Chip>
            </>
          )}
          {!phoneMap && (
            <Chip
              active={!places}
              onClick={() => update({ mode: places ? "professionals" : "establishments" })}
            >
              <Users aria-hidden className="size-4" />
              {t("mode_professionals")}
              {!places && <X aria-hidden className="size-4" />}
            </Chip>
          )}
          {places && (
            <Button
              variant="outline"
              onClick={() => void toggleMap()}
              className="ms-auto hidden rounded-full lg:inline-flex"
            >
              {isMapView ? <List /> : <MapIcon />}
              {isMapView ? t("list_short") : t("map_short")}
            </Button>
          )}
        </div>

        {places && !phoneMap && (
          <ul
            ref={categoryRow}
            className="scrollbar-hide -mx-4 mb-4 flex gap-1 overflow-x-auto border-b px-4 sm:-mx-6 sm:px-6"
          >
            {shownCategories?.map((c) => {
              const on = params.category === c.default_name;
              return (
                <li key={c.id} className="shrink-0">
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() =>
                      update({ category: on ? "" : c.default_name, service: "", type: "" })
                    }
                    className={`flex h-full min-w-19 flex-col items-center gap-0.5 border-b-3 px-2 pb-2 pt-1.5 text-sm font-semibold transition-colors ${
                      on
                        ? "border-primary"
                        : "border-transparent text-foreground/75 hover:border-border hover:text-foreground"
                    }`}
                  >
                    <PropImage name={propForCategory(c.default_name)} eager className="size-10" />
                    <span className="whitespace-nowrap">{categoryName(c, lang)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {places && params.sort === "nearest" && geo.status === "denied" && (
          <p role="status" className="pb-3 text-muted-foreground">
            {t("location_blocked")}
          </p>
        )}

        {!phoneMap && (
          <div
            className={
              isMapView
                ? "grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]"
                : undefined
            }
          >
            <div className="min-w-0 pt-1">
              {list}
              {places && (
                <>
                  <div ref={sentinelRef} className="h-1" />
                  {results.isFetchingNextPage && (
                    <div className="mt-6 flex justify-center">
                      <Loader className="size-6 animate-spin text-foreground" />
                    </div>
                  )}
                </>
              )}
            </div>
            {isMapView && (
              <div className="sticky top-24 h-[calc(100dvh-7.5rem)] min-h-96">{map}</div>
            )}
          </div>
        )}
      </main>

      {phoneMap && isEmpty && (
        <p
          role="status"
          className="glass-chrome fixed inset-x-4 bottom-[calc(9.5rem+env(safe-area-inset-bottom))] z-10 mx-auto w-fit rounded-3xl px-5 py-3 text-center font-semibold"
        >
          {t("no_shops_match")}
        </p>
      )}

      {places && (
        <button
          type="button"
          onClick={() => void toggleMap()}
          className={`fixed z-20 flex min-h-12 items-center gap-2 rounded-full bg-primary px-5 font-semibold text-primary-foreground shadow-elevation-medium lg:hidden ${
            phoneMap
              ? // Same place as the button that opened the map; the row of salons sits under it.
                `left-1/2 -translate-x-1/2 ${mapPins.some((p) => p.lat != null) ? "bottom-[calc(13.75rem+env(safe-area-inset-bottom))]" : "bottom-[calc(5.75rem+env(safe-area-inset-bottom))]"}`
              : "above-nav bottom-[calc(5.75rem+env(safe-area-inset-bottom))] left-1/2 [--above-nav-x:-50%]"
          }`}
        >
          {isMapView ? <List className="size-5" /> : <MapIcon className="size-5" />}
          {isMapView ? t("list_short") : t("map_short")}
        </button>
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

      <FilterDrawer
        open={filterOpen}
        initial={filterState}
        onClose={() => setFilterOpen(false)}
        onApply={applyFilters}
      />
    </div>
  );
}

/** Small to look at; the finger gets a little more room above and below than is drawn. */
function Chip({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`relative flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm font-semibold transition-colors after:absolute after:inset-x-0 after:-inset-y-1 ${
        active
          ? "border-primary bg-primary-surface ring-1 ring-primary"
          : "bg-card hover:border-primary/50"
      }`}
    >
      {children}
    </button>
  );
}
