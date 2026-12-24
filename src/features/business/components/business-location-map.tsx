import { useEffect, useRef } from "react";
import mapboxgl from "mapbox-gl";

import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { canShowMaps, createMap, photoPin } from "@/lib/dallty-map";

/**
 * The street around a salon, with the salon's photo as its pin. A picture, not a map to play
 * with: "Get directions" is right below. Only ever shown with the salon's real coordinates,
 * never a city center.
 */
export default function BusinessLocationMap({
  lat,
  lng,
  name,
  image,
}: {
  lat: number;
  lng: number;
  name: string;
  image: string | null;
}) {
  const { t: tc } = useTranslation("client");
  const { lang } = useLocale();
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!containerRef.current || !canShowMaps()) return;
    const map = createMap(containerRef.current, lang, {
      center: [lng, lat],
      zoom: 15.5,
      interactive: false,
    });
    const el = document.createElement("div");
    el.className = "map-pin map-pin-selected";
    el.append(photoPin(image ? [image] : []));
    new mapboxgl.Marker({ element: el, anchor: "bottom" }).setLngLat([lng, lat]).addTo(map);
    return () => map.remove();
  }, [lat, lng, image, lang]);

  return (
    <div
      ref={containerRef}
      role="img"
      aria-label={tc("map_showing_s_location", { v1: name })}
      className="h-56 w-full overflow-hidden rounded-3xl bg-secondary"
    />
  );
}
