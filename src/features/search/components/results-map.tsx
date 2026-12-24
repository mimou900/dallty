import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import { Link } from "@tanstack/react-router";
import { Loader, Locate, MapPin as Pin, Minus, Plus } from "@/components/icons";

import type { Lang } from "@/lib/dallty-content";
import { Rating } from "@/features/business/components/business-card";
import { EmptyState } from "@/components/shared/empty-state";
import { FavoriteButton } from "@/features/business/components/favorite-button";
import { haversineKm, type Coords } from "@/features/search/use-user-location";
import { canShowMaps, createMap, photoPin } from "@/lib/dallty-map";
import { useTranslation } from "@/lib/i18n/hooks";

export type MapPin = {
  id: string;
  slug: string;
  lat: number | null;
  lng: number | null;
  en: { name: string; area: string };
  ar: { name: string; area: string };
  image: string;
  rating: number;
  reviews: number;
  category?: string;
  open: boolean;
  distanceKm: number | null;
};

type Located = MapPin & { lat: number; lng: number };

/** Groups pins whose photos would overlap on screen at the current zoom. The
 *  selected pin always stays on its own. */
function groupPins(map: mapboxgl.Map, pins: Located[], selectedId: string | null) {
  const groups: { pins: Located[]; x: number; y: number }[] = [];
  for (const pin of pins) {
    const p = map.project([pin.lng, pin.lat]);
    const near =
      pin.id === selectedId
        ? undefined
        : groups.find(
            (g) =>
              g.pins[0].id !== selectedId && Math.abs(g.x - p.x) < 50 && Math.abs(g.y - p.y) < 56,
          );
    if (near) near.pins.push(pin);
    else groups.push({ pins: [pin], x: p.x, y: p.y });
  }
  return groups;
}

function pinButton(name: string, className: string, face: HTMLElement) {
  const el = document.createElement("button");
  el.type = "button";
  // Mapbox calls its markers images unless told otherwise.
  el.setAttribute("role", "button");
  el.className = `map-pin ${className}`;
  el.setAttribute("aria-label", name);
  el.append(face);
  return el;
}

/** Further than this is another town: not what "near me" means. */
const NEAR_KM = 40;

/**
 * What the map shows first. Around the visitor when we know where they are: them in the middle and
 * their closest salons, all whole on the screen. Else every salon found.
 */
function firstView(pins: Located[], me: Coords | null) {
  const bounds = new mapboxgl.LngLatBounds();
  if (!me) {
    pins.forEach((p) => bounds.extend([p.lng, p.lat]));
    return bounds;
  }
  const near = pins
    .map((p) => ({ p, km: haversineKm(me, p) }))
    .filter((x) => x.km <= NEAR_KM)
    .sort((a, b) => a.km - b.km)
    .slice(0, 8);
  // Nobody close: about the size of a wilaya, to see where they are.
  if (!near.length) {
    bounds.extend([me.lng - 0.5, me.lat - 0.4]);
    bounds.extend([me.lng + 0.5, me.lat + 0.4]);
  }
  for (const { p } of near) {
    bounds.extend([p.lng, p.lat]);
    bounds.extend([2 * me.lng - p.lng, 2 * me.lat - p.lat]);
  }
  return bounds;
}

/**
 * The results map. Every pin is the salon's own photo, with its rating once it has one; the
 * selected one is bigger and shows the name. On phones the
 * salons are a swipeable strip: swiping moves the map, tapping a pin moves the
 * strip. On desktop the list sits beside the map and shares the selection.
 */
export function ResultsMap({
  businesses,
  lang,
  userLocation,
  selectedId,
  onSelect,
  onLocate,
  askLocation,
  locating,
  context,
}: {
  businesses: MapPin[];
  lang: Lang;
  userLocation: Coords | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Asks for the visitor's position; only ever called from a tap. */
  onLocate: () => Promise<Coords | null>;
  /** We do not know where they are: offer to turn it on. */
  askLocation: boolean;
  locating: boolean;
  /** What was searched. A place of its own is shown whole, wherever the visitor is. */
  context: { key: string; place: boolean };
}) {
  const { t } = useTranslation("marketplace");
  const containerRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLUListElement>(null);
  const [map, setMap] = useState<mapboxgl.Map | null>(null);
  const [failed, setFailed] = useState(false);
  /** The salons inside the view, once the visitor moved it; null shows them all. */
  const [inView, setInView] = useState<Set<string> | null>(null);
  /** The visitor's own view wins over ours, until they search for something else. */
  const theirs = useRef(false);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;

  // The list is made anew at every render; its pins only change with what they show.
  const pinsKey = JSON.stringify(
    businesses.map((b) => [b.id, b.lat, b.lng, b.image, b.rating, b.distanceKm, b.open]),
  );
  const located = useMemo(() => {
    const pins = businesses.filter((b): b is Located => b.lat != null && b.lng != null);
    return userLocation
      ? pins.sort((a, b) => haversineKm(userLocation, a) - haversineKm(userLocation, b))
      : pins;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pinsKey, userLocation]);
  const locatedNow = useRef(located);
  locatedNow.current = located;
  const nameOf = useCallback(
    (b: MapPin) => (lang === "ar" ? b.ar.name : b.en.name) || b.en.name,
    [lang],
  );

  useEffect(() => {
    if (!containerRef.current) return;
    if (!canShowMaps()) {
      setFailed(true);
      return;
    }
    const m = createMap(containerRef.current, lang);
    // Not "load", which waits for every last tile: on a slow phone the salons would come late.
    m.once("style.load", () => setMap(m));
    m.on("error", (e) => {
      const status = (e.error as { status?: number } | undefined)?.status;
      if (status === 401 || status === 403) setFailed(true);
    });
    m.on("click", () => selectRef.current(null));
    // Every move is the visitor's, but for the ones we mark: `settled` when we framed the salons,
    // `selecting` when the map only slides to the salon they chose.
    m.on("moveend", (e) => {
      const { settled, selecting } = e as { settled?: boolean; selecting?: boolean };
      if (selecting) return;
      if (!settled) theirs.current = true;
      const box = m.getBounds();
      if (!box) return;
      setInView(
        new Set(locatedNow.current.filter((p) => box.contains([p.lng, p.lat])).map((p) => p.id)),
      );
    });
    // The split view and rotating the phone both resize the box.
    const observer = new ResizeObserver(() => m.resize({ settled: true }));
    observer.observe(containerRef.current);
    return () => {
      observer.disconnect();
      m.remove();
      setMap(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Pins: redrawn for new results, a new selection, or once a move settles.
  useEffect(() => {
    if (!map) return;
    let markers: mapboxgl.Marker[] = [];
    const draw = () => {
      markers.forEach((m) => m.remove());
      markers = groupPins(map, located, selectedId).map(({ pins }) => {
        const [first] = pins;
        if (pins.length > 1) {
          const lng = pins.reduce((n, p) => n + p.lng, 0) / pins.length;
          const lat = pins.reduce((n, p) => n + p.lat, 0) / pins.length;
          const el = pinButton(
            t("map_group_aria", { count: pins.length }),
            "map-pin-group",
            photoPin(
              pins.map((p) => p.image),
              undefined,
              pins.length,
            ),
          );
          el.addEventListener("click", (e) => {
            e.stopPropagation();
            map.easeTo({ center: [lng, lat], zoom: Math.min(map.getZoom() + 2, 17) });
          });
          return new mapboxgl.Marker({ element: el }).setLngLat([lng, lat]).addTo(map);
        }
        const selected = first.id === selectedId;
        const score = first.reviews > 0 ? `★ ${first.rating.toFixed(1)}` : undefined;
        const el = pinButton(
          [nameOf(first), score ?? t("badge_new")].join(", "),
          selected ? "map-pin-selected" : "",
          photoPin([first.image], selected ? nameOf(first) : score),
        );
        el.setAttribute("aria-pressed", String(selected));
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          selectRef.current(first.id);
        });
        const marker = new mapboxgl.Marker({ element: el, anchor: "bottom" })
          .setLngLat([first.lng, first.lat])
          .addTo(map);
        if (selected) el.style.zIndex = "2";
        return marker;
      });
    };
    draw();
    map.on("moveend", draw);
    return () => {
      map.off("moveend", draw);
      markers.forEach((m) => m.remove());
    };
  }, [map, located, selectedId, nameOf, t]);

  const frame = useCallback(
    (pins: Located[], me: Coords | null, slow: boolean) => {
      const bounds = firstView(pins, me);
      if (!map || bounds.isEmpty()) return;
      const phone = window.matchMedia("(max-width: 1023px)").matches;
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      map.fitBounds(
        bounds,
        {
          // Clear of the search on top and of the cards below: no pin is cut.
          padding: phone
            ? { top: 210, bottom: 280, left: 50, right: 50 }
            : { top: 90, bottom: 70, left: 70, right: 70 },
          maxZoom: 14.5,
          duration: slow && !calm ? 900 : 0,
        },
        { settled: true },
      );
    },
    [map],
  );

  // Shown again for a new search, more salons or a position just given.
  const shownFor = useRef<string | null>(null);
  useEffect(() => {
    if (!map) return;
    if (shownFor.current !== context.key) theirs.current = false;
    if (theirs.current) return;
    frame(located, context.place ? null : userLocation, shownFor.current !== null);
    if (located.length || userLocation) shownFor.current = context.key;
  }, [map, frame, located, userLocation, context.key, context.place]);

  useEffect(() => {
    if (!map || !userLocation) return;
    const el = document.createElement("div");
    el.className = "map-me";
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", t("map_you"));
    const marker = new mapboxgl.Marker({ element: el })
      .setLngLat([userLocation.lng, userLocation.lat])
      .addTo(map);
    return () => {
      marker.remove();
    };
  }, [map, userLocation, t]);

  // Bring the selected salon into view, on the map and in the strip.
  useEffect(() => {
    const pin = located.find((b) => b.id === selectedId);
    if (!map || !pin) return;
    map.easeTo({ center: [pin.lng, pin.lat], duration: 350 }, { selecting: true });
    const strip = stripRef.current;
    const card = strip?.querySelector<HTMLElement>(`[data-id="${CSS.escape(pin.id)}"]`);
    if (strip && card) {
      const delta =
        card.getBoundingClientRect().left +
        card.offsetWidth / 2 -
        (strip.getBoundingClientRect().left + strip.clientWidth / 2);
      if (Math.abs(delta) > 24) strip.scrollBy({ left: delta, behavior: "smooth" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, selectedId]);

  const shown = inView ? located.filter((b) => inView.has(b.id) || b.id === selectedId) : located;

  async function locate() {
    const me = await onLocate();
    if (!me) return;
    theirs.current = false;
    frame(located, me, true);
  }

  // Swiping the strip selects the card that comes to rest in the middle.
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    let timer: ReturnType<typeof setTimeout>;
    let touched = false;
    const touch = () => {
      touched = true;
    };
    const settle = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!touched) return;
        touched = false;
        const box = strip.getBoundingClientRect();
        const middle = box.left + box.width / 2;
        const hit = [...strip.children].find((c) => {
          const r = c.getBoundingClientRect();
          return r.left <= middle && r.right >= middle;
        }) as HTMLElement | undefined;
        if (hit?.dataset.id) selectRef.current(hit.dataset.id);
      }, 140);
    };
    strip.addEventListener("pointerdown", touch, { passive: true });
    strip.addEventListener("wheel", touch, { passive: true });
    strip.addEventListener("scroll", settle, { passive: true });
    return () => {
      clearTimeout(timer);
      strip.removeEventListener("pointerdown", touch);
      strip.removeEventListener("wheel", touch);
      strip.removeEventListener("scroll", settle);
    };
  }, [shown.length, failed]);

  if (failed) {
    return (
      <div className="grid size-full place-items-center bg-primary-surface px-6">
        <EmptyState prop="map" title={t("map_unavailable")} subtitle={t("map_unavailable_sub")} />
      </div>
    );
  }

  const control = "grid size-11 place-items-center transition-colors hover:bg-secondary";

  return (
    <div className="relative size-full overflow-hidden bg-secondary lg:rounded-4xl">
      <div ref={containerRef} className="size-full" />

      {map && (
        <div className="pointer-events-none absolute inset-x-3 top-[calc(8.75rem+env(safe-area-inset-top))] flex justify-center lg:top-4">
          {askLocation ? (
            <button
              type="button"
              disabled={locating}
              onClick={() => void locate()}
              className="pointer-events-auto flex min-h-13 items-center gap-3 rounded-full bg-card py-1.5 pe-1.5 ps-5 text-start font-semibold leading-tight shadow-elevation-medium"
            >
              {t("map_ask_title")}
              <span className="flex min-h-10 shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 text-primary-foreground">
                {locating ? (
                  <Loader aria-hidden className="size-5 animate-spin" />
                ) : (
                  <Pin aria-hidden className="size-5" />
                )}
                {t("map_ask_btn")}
              </span>
            </button>
          ) : inView && !shown.length && located.length ? (
            <button
              type="button"
              onClick={() => {
                const at = map.getCenter();
                const closest = [...located]
                  .sort((a, b) => haversineKm(at, a) - haversineKm(at, b))
                  .slice(0, 3);
                frame(closest, null, true);
              }}
              className="pointer-events-auto flex min-h-13 items-center gap-3 rounded-full bg-card py-1.5 pe-1.5 ps-5 font-semibold leading-tight shadow-elevation-medium"
            >
              {t("map_none_here")}
              <span className="flex min-h-10 shrink-0 items-center rounded-full bg-primary px-4 text-primary-foreground">
                {t("map_go_nearest")}
              </span>
            </button>
          ) : (
            shown.length > 0 && (
              <p
                role="status"
                className="glass-chrome flex min-h-10 items-center rounded-full px-4 font-semibold"
              >
                {shown.length === 1
                  ? t("map_in_view_one")
                  : t("map_in_view_many", { v1: shown.length })}
              </p>
            )
          )}
        </div>
      )}

      <div className="absolute end-3 top-[calc(12.75rem+env(safe-area-inset-top))] flex flex-col gap-2 lg:end-4 lg:top-4">
        <button
          type="button"
          aria-label={t("location_use_current")}
          onClick={() => void locate()}
          className={`glass-chrome rounded-full ${control}`}
        >
          {locating ? <Loader className="size-5 animate-spin" /> : <Locate className="size-5" />}
        </button>
        <div className="glass-chrome hidden flex-col overflow-hidden rounded-3xl lg:flex">
          <button
            type="button"
            aria-label={t("map_zoom_in")}
            onClick={() => map?.zoomIn()}
            className={control}
          >
            <Plus className="size-5" />
          </button>
          <button
            type="button"
            aria-label={t("map_zoom_out")}
            onClick={() => map?.zoomOut()}
            className={control}
          >
            <Minus className="size-5" />
          </button>
        </div>
      </div>

      <ul
        ref={stripRef}
        aria-label={t("mode_establishments")}
        className="scrollbar-hide absolute inset-x-0 bottom-[calc(5.75rem+env(safe-area-inset-bottom))] flex snap-x snap-mandatory gap-3 overflow-x-auto px-[7vw] pb-2 pt-1 md:bottom-4 lg:hidden"
      >
        {shown.map((b) => (
          <li
            key={b.id}
            data-id={b.id}
            className={`relative w-[86vw] max-w-sm shrink-0 snap-center rounded-3xl bg-card shadow-elevation-medium ${
              b.id === selectedId ? "ring-2 ring-primary" : ""
            }`}
          >
            <Link
              to="/business/$businessSlug"
              params={{ businessSlug: b.slug }}
              className="flex items-center gap-3 rounded-3xl p-2.5 pe-14"
            >
              <img
                src={b.image}
                alt=""
                loading="lazy"
                className="size-22 shrink-0 rounded-xl object-cover"
              />
              <span className="min-w-0">
                <span className="block truncate font-semibold">{nameOf(b)}</span>
                <Rating rating={b.rating} reviews={b.reviews} lang={lang} className="text-sm" />
                <span className="block truncate text-sm text-muted-foreground">
                  {[
                    b.distanceKm != null ? `${b.distanceKm.toFixed(1)} ${t("km")}` : null,
                    lang === "ar" ? b.ar.area : b.en.area,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
                {b.open && (
                  <span className="block text-sm font-semibold text-foreground">{t("open")}</span>
                )}
              </span>
            </Link>
            <FavoriteButton
              kind="business"
              targetId={b.id}
              label={nameOf(b)}
              className="absolute end-1.5 top-1.5"
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

export default ResultsMap;
