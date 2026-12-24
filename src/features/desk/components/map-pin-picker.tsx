import { useEffect, useRef, useState } from "react";
import mapboxgl from "mapbox-gl";

import { MapPin, Minus, Plus } from "@/components/icons";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { canShowMaps, createMap, roughPlace } from "@/lib/dallty-map";

export type LatLng = { lat: number; lng: number };

/**
 * The salon's exact place: tap the map or drag the pin onto the door. Before there is a pin, the
 * map opens on the written address, only to have less to search.
 */
export default function MapPinPicker({
  value,
  onChange,
  address,
  countryCode,
}: {
  value: LatLng | null;
  onChange: (next: LatLng) => void;
  address: string;
  countryCode: string;
}) {
  const { t } = useTranslation("desk");
  const { t: tm } = useTranslation("marketplace");
  const { lang } = useLocale();
  const boxRef = useRef<HTMLDivElement | null>(null);
  const markerRef = useRef<mapboxgl.Marker | null>(null);
  const changeRef = useRef(onChange);
  changeRef.current = onChange;
  const startRef = useRef(value);

  const [map, setMap] = useState<mapboxgl.Map | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!boxRef.current) return;
    if (!canShowMaps()) {
      setFailed(true);
      return;
    }
    const start = startRef.current;
    const m = createMap(boxRef.current, lang, {
      ...(start && { center: [start.lng, start.lat] as [number, number], zoom: 16 }),
      // One finger scrolls the page, two move the map.
      cooperativeGestures: true,
      locale: {
        "TouchPanBlocker.Message": t("map_two_fingers"),
        "ScrollZoomBlocker.CtrlMessage": t("map_ctrl_scroll"),
        "ScrollZoomBlocker.CmdMessage": t("map_ctrl_scroll"),
      },
    });
    m.on("click", (e) => changeRef.current({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
    m.on("error", (e) => {
      const status = (e.error as { status?: number } | undefined)?.status;
      if (status === 401 || status === 403) setFailed(true);
    });
    const observer = new ResizeObserver(() => m.resize());
    observer.observe(boxRef.current);
    setMap(m);
    return () => {
      observer.disconnect();
      markerRef.current = null;
      m.remove();
      setMap(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // No pin yet: look at the address, once they stop typing.
  const hasPin = value !== null;
  useEffect(() => {
    if (!map || hasPin) return;
    let stale = false;
    const timer = setTimeout(() => {
      void roughPlace(address, countryCode).then((at) => {
        if (at && !stale) map.easeTo({ center: at, zoom: 14 });
      });
    }, 700);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [map, hasPin, address, countryCode]);

  useEffect(() => {
    if (!map) return;
    if (!value) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    if (!markerRef.current) {
      const el = document.createElement("div");
      el.className = "map-door";
      const marker = new mapboxgl.Marker({ element: el, anchor: "bottom", draggable: true });
      marker.on("dragend", () => {
        const at = marker.getLngLat();
        changeRef.current({ lat: at.lat, lng: at.lng });
      });
      markerRef.current = marker.setLngLat([value.lng, value.lat]).addTo(map);
    } else {
      markerRef.current.setLngLat([value.lng, value.lat]);
    }
    // "I'm in my salon now" can be far from what is on screen. A tap never is.
    if (!map.getBounds()?.contains([value.lng, value.lat]) || map.getZoom() < 13) {
      map.jumpTo({ center: [value.lng, value.lat], zoom: Math.max(map.getZoom(), 16) });
    }
    // Compared by coordinates: a new object with the same place must not move the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, value?.lat, value?.lng]);

  // Without the map the address is enough.
  if (failed) return null;

  const zoom = "grid size-11 place-items-center hover:bg-secondary";
  return (
    <div>
      <p className="mb-2 flex items-center gap-2 text-lg font-semibold">
        <MapPin aria-hidden className="size-5 shrink-0" />
        {t("set_pin")}
      </p>
      <div className="relative h-80 overflow-hidden rounded-3xl border bg-secondary">
        <div ref={boxRef} data-pin-map className="size-full" />
        <div className="absolute end-3 top-3 overflow-hidden rounded-2xl bg-card shadow-elevation-medium">
          <button
            type="button"
            aria-label={tm("map_zoom_in")}
            onClick={() => map?.zoomIn()}
            className={zoom}
          >
            <Plus className="size-5" />
          </button>
          <button
            type="button"
            aria-label={tm("map_zoom_out")}
            onClick={() => map?.zoomOut()}
            className={zoom}
          >
            <Minus className="size-5" />
          </button>
        </div>
      </div>
    </div>
  );
}
