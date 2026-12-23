import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";
import { Link } from "@tanstack/react-router";
import { Locate, Minus, Plus } from "@/components/icons";

import type { Lang } from "@/lib/dallty-content";
import type { ViewportBounds } from "@/features/search/use-search-results";
import { Rating } from "@/features/business/components/business-card";
import { EmptyState } from "@/components/shared/empty-state";
import { FavoriteButton } from "@/features/business/components/favorite-button";
import { useTranslation } from "@/lib/i18n/hooks";

const TOKEN: string = import.meta.env.VITE_MAPBOX_TOKEN ?? "";
mapboxgl.accessToken = TOKEN;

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

/** Groups pins whose labels would overlap on screen at the current zoom. The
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
              g.pins[0].id !== selectedId && Math.abs(g.x - p.x) < 58 && Math.abs(g.y - p.y) < 36,
          );
    if (near) near.pins.push(pin);
    else groups.push({ pins: [pin], x: p.x, y: p.y });
  }
  return groups;
}

/** textContent only: names come from businesses, so they never touch innerHTML. */
function markerButton(label: string, text: string, className: string) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = `map-pin ${className}`;
  el.setAttribute("aria-label", label);
  const face = document.createElement("span");
  face.textContent = text;
  el.append(face);
  return el;
}

/**
 * The results map. Pins show the rating, because that is what people compare;
 * the selected one turns green and lime and shows the name. On phones the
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
  onSearchThisArea,
}: {
  businesses: MapPin[];
  lang: Lang;
  userLocation?: { lat: number; lng: number } | null;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  /** Asks for the visitor's position; only ever called from a tap. */
  onLocate: () => Promise<{ lat: number; lng: number } | null>;
  onSearchThisArea: (bounds: ViewportBounds) => void;
}) {
  const { t } = useTranslation("marketplace");
  const containerRef = useRef<HTMLDivElement>(null);
  const stripRef = useRef<HTMLUListElement>(null);
  const [map, setMap] = useState<mapboxgl.Map | null>(null);
  const [failed, setFailed] = useState(false);
  const [moved, setMoved] = useState(false);
  const fitted = useRef(false);
  const selectRef = useRef(onSelect);
  selectRef.current = onSelect;

  const located = useMemo(
    () => businesses.filter((b): b is Located => b.lat != null && b.lng != null),
    [businesses],
  );
  const nameOf = useCallback(
    (b: MapPin) => (lang === "ar" ? b.ar.name : b.en.name) || b.en.name,
    [lang],
  );

  useEffect(() => {
    if (!containerRef.current) return;
    if (!TOKEN || !mapboxgl.supported()) {
      setFailed(true);
      return;
    }
    const m = new mapboxgl.Map({
      container: containerRef.current,
      style: "mapbox://styles/mapbox/light-v11",
      center: [3.05, 36.75],
      zoom: 11,
      minZoom: 4,
      pitchWithRotate: false,
      dragRotate: false,
      attributionControl: false,
      // Arabic labels need a plugin the site's script policy blocks, so Arabic
      // visitors get the French place names used on Algerian road signs.
      language: lang === "ar" ? "fr" : lang,
    });
    m.touchZoomRotate.disableRotation();
    m.addControl(new mapboxgl.AttributionControl({ compact: true }), "bottom-left");
    m.on("load", () => {
      // Brand the neutral base map: soft mint land, cool water, quiet parks.
      const paint: [string, "background-color" | "fill-color", string][] = [
        ["land", "background-color", "#f3f7f2"],
        ["landuse", "fill-color", "#dcebd9"],
        ["national-park", "fill-color", "#dcebd9"],
        ["water", "fill-color", "#bfdde0"],
      ];
      for (const [layer, prop, color] of paint) {
        if (m.getLayer(layer)) m.setPaintProperty(layer, prop, color);
      }
      setMap(m);
    });
    m.on("error", (e) => {
      const status = (e.error as { status?: number } | undefined)?.status;
      if (status === 401 || status === 403) setFailed(true);
    });
    m.on("click", () => selectRef.current(null));
    // `originalEvent` is only set when a person moved the map.
    m.on("moveend", (e) => {
      if ((e as { originalEvent?: unknown }).originalEvent) setMoved(true);
    });
    // The split view and rotating the phone both resize the box.
    const observer = new ResizeObserver(() => m.resize());
    observer.observe(containerRef.current);
    return () => {
      observer.disconnect();
      m.remove();
      setMap(null);
      fitted.current = false;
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
          const el = markerButton(
            t("map_group_aria", { count: pins.length }),
            String(pins.length),
            "map-pin-group",
          );
          el.addEventListener("click", (e) => {
            e.stopPropagation();
            map.easeTo({ center: [lng, lat], zoom: Math.min(map.getZoom() + 2, 17) });
          });
          return new mapboxgl.Marker({ element: el }).setLngLat([lng, lat]).addTo(map);
        }
        const selected = first.id === selectedId;
        const score = first.reviews > 0 ? `★ ${first.rating.toFixed(1)}` : t("badge_new");
        const el = markerButton(
          `${nameOf(first)}, ${score}`,
          selected ? nameOf(first) : score,
          selected ? "map-pin-selected" : "",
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

  // Frame the results once. After that the visitor's own view wins.
  useEffect(() => {
    if (!map || fitted.current || (located.length === 0 && !userLocation)) return;
    const bounds = new mapboxgl.LngLatBounds();
    located.forEach((b) => bounds.extend([b.lng, b.lat]));
    if (located.length === 0 && userLocation) bounds.extend([userLocation.lng, userLocation.lat]);
    const phone = window.matchMedia("(max-width: 1023px)").matches;
    map.fitBounds(bounds, {
      padding: phone
        ? { top: 130, bottom: 280, left: 50, right: 50 }
        : { top: 90, bottom: 70, left: 70, right: 70 },
      maxZoom: 14,
      duration: 0,
    });
    fitted.current = true;
  }, [map, located, userLocation]);

  useEffect(() => {
    if (!map || !userLocation) return;
    const el = document.createElement("div");
    el.className = "map-me";
    el.setAttribute("role", "img");
    el.setAttribute("aria-label", t("location_use_current_label"));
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
    const phone = window.matchMedia("(max-width: 1023px)").matches;
    map.easeTo({ center: [pin.lng, pin.lat], offset: phone ? [0, -70] : [0, 0], duration: 350 });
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
  }, [located.length, failed]);

  if (failed) {
    return (
      <div className="grid size-full place-items-center bg-primary-surface px-6">
        <EmptyState prop="map" title={t("map_unavailable")} subtitle={t("map_unavailable_sub")} />
      </div>
    );
  }

  const control = "grid size-11 place-items-center transition-colors hover:bg-secondary";

  return (
    <div className="relative size-full overflow-hidden bg-[#f3f7f2] lg:rounded-4xl">
      <div ref={containerRef} className="size-full" />

      {moved && map && (
        <div className="pointer-events-none absolute inset-x-0 top-[calc(5.75rem+env(safe-area-inset-top))] flex justify-center lg:top-4">
          <button
            type="button"
            onClick={() => {
              const b = map.getBounds();
              if (!b) return;
              setMoved(false);
              onSearchThisArea({
                minLat: b.getSouth(),
                maxLat: b.getNorth(),
                minLng: b.getWest(),
                maxLng: b.getEast(),
              });
            }}
            className="glass-chrome pointer-events-auto min-h-11 rounded-full px-5 font-semibold"
          >
            {t("search_this_area")}
          </button>
        </div>
      )}

      <div className="absolute end-3 top-[calc(9.25rem+env(safe-area-inset-top))] flex flex-col gap-2 lg:end-4 lg:top-4">
        <button
          type="button"
          aria-label={t("location_use_current")}
          onClick={() =>
            void onLocate().then((c) => {
              if (c) map?.easeTo({ center: [c.lng, c.lat], zoom: Math.max(map.getZoom(), 13) });
            })
          }
          className={`glass-chrome rounded-full ${control}`}
        >
          <Locate className="size-5" />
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
        {located.map((b) => (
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
