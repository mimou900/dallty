import mapboxgl from "mapbox-gl";
import "mapbox-gl/dist/mapbox-gl.css";

import type { Lang } from "@/lib/dallty-content";

const TOKEN: string = import.meta.env.VITE_MAPBOX_TOKEN ?? "";
mapboxgl.accessToken = TOKEN;

/** Alger, until something better is known. */
export const DEFAULT_CENTER: [number, number] = [3.0588, 36.7538];

export const canShowMaps = () => Boolean(TOKEN) && mapboxgl.supported();

/**
 * Dallty's look, on every map of the site: warm land, mint parks, clear water, white streets.
 * A flat style on purpose: Mapbox's 3D one is slow on the phones most people have.
 */
const COLORS: [layer: string, property: "background-color" | "fill-color", color: string][] = [
  ["land", "background-color", "#f7f4ec"],
  ["landcover", "fill-color", "#dcedd3"],
  ["national-park", "fill-color", "#cbe6c1"],
  ["landuse", "fill-color", "#cbe6c1"],
  ["water", "fill-color", "#a5d8e8"],
  ["water-depth", "fill-color", "#a5d8e8"],
  ["building", "fill-color", "#ebe5d8"],
];

/** Other businesses are not what people came for, and they hide the salons. */
const HIDDEN = ["poi-label", "airport-label", "gate-label", "building-entrance"];

function paint(map: mapboxgl.Map) {
  for (const [layer, property, color] of COLORS) {
    if (map.getLayer(layer)) map.setPaintProperty(layer, property, color);
  }
  for (const layer of HIDDEN) {
    if (map.getLayer(layer)) map.setLayoutProperty(layer, "visibility", "none");
  }
}

export function createMap(
  container: HTMLElement,
  lang: Lang,
  options: Partial<mapboxgl.MapOptions> = {},
): mapboxgl.Map {
  const map = new mapboxgl.Map({
    container,
    style: "mapbox://styles/mapbox/streets-v12",
    center: DEFAULT_CENTER,
    zoom: 11,
    minZoom: 4,
    pitchWithRotate: false,
    dragRotate: false,
    attributionControl: false,
    // Arabic labels need a plugin the site's script policy blocks, so Arabic visitors get the
    // French place names used on Algerian road signs.
    language: lang === "ar" ? "fr" : lang,
    ...options,
  });
  map.once("style.load", () => paint(map));
  map.touchZoomRotate.disableRotation();
  // Mapbox asks for its credit on every map.
  map.addControl(new mapboxgl.AttributionControl({ compact: true }), "bottom-left");
  return map;
}

/** A salon's own photo as its pin. Built node by node: names never touch innerHTML. */
export function photoPin(images: string[], label?: string, count?: number): HTMLElement {
  const face = document.createElement("span");
  face.className = "map-pin-face";
  for (const src of images.slice(0, 2)) {
    const photo = document.createElement("img");
    photo.src = src;
    photo.alt = "";
    photo.draggable = false;
    photo.className = "map-pin-photo";
    face.append(photo);
  }
  if (count) {
    const badge = document.createElement("span");
    badge.className = "map-pin-count";
    badge.textContent = String(count);
    face.append(badge);
  }
  if (label) {
    const text = document.createElement("span");
    text.className = "map-pin-label";
    text.textContent = label;
    face.append(text);
  }
  return face;
}

/** Roughly where a written address is. Only to aim the map: the pin is always put by a person. */
export async function roughPlace(
  text: string,
  countryCode: string,
): Promise<[number, number] | null> {
  if (!TOKEN || !text.trim()) return null;
  const params = new URLSearchParams({
    q: text.trim().slice(0, 200),
    country: countryCode.toLowerCase(),
    limit: "1",
    access_token: TOKEN,
  });
  try {
    const answer = await fetch(`https://api.mapbox.com/search/geocode/v6/forward?${params}`);
    if (!answer.ok) return null;
    const found = (await answer.json()) as {
      features?: { geometry: { coordinates: [number, number] } }[];
    };
    return found.features?.[0]?.geometry.coordinates ?? null;
  } catch {
    return null;
  }
}
