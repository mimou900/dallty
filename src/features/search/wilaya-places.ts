import { provinceOfCity, provincesFor, type Province } from "@/features/search/arab-cities";
import { haversineKm, type Coords } from "@/features/search/distance";

/** "Near me" never goes further, on the map as in the lists: beyond is another town. */
export const NEAR_KM = 40;

/** The chief town of each wilaya, in their official order: 1 Adrar, 2 Chlef… 69. */
const CHIEF_TOWNS = [
  "27.87,-0.29 36.165,1.334 33.8,2.865 35.875,7.113 35.556,6.174 36.751,5.056 34.85,5.728",
  "31.617,-2.215 36.47,2.828 36.375,3.9 22.785,5.523 35.404,8.124 34.878,-1.315 35.371,1.317",
  "36.712,4.046 36.74,3.06 34.673,3.263 36.82,5.766 36.191,5.414 34.83,0.152 36.876,6.909",
  "35.19,-0.631 36.9,7.767 36.462,7.426 36.365,6.615 36.264,2.754 35.931,0.089 35.706,4.542",
  "35.396,0.14 31.949,5.325 35.697,-0.633 33.683,1.019 26.483,8.467 36.073,4.761 36.766,3.477",
  "36.767,8.314 27.674,-8.147 35.607,1.811 33.356,6.863 35.436,7.143 36.286,7.951 36.589,2.447",
  "36.45,6.264 36.264,1.968 33.267,-0.313 35.297,-1.14 32.491,3.674 35.737,0.556 29.258,0.231",
  "21.329,0.954 34.416,5.065 30.13,-2.167 27.194,2.46 19.567,5.772 33.105,6.058 24.554,9.484",
  "33.95,5.924 30.583,2.883 34.113,2.102 35.389,5.366 35.224,5.709 34.745,8.06 34.223,-1.256",
  "35.212,2.319 35.451,2.906 34.154,3.503 35.889,2.749 35.213,4.174 32.893,0.549",
]
  .join(" ")
  .split(" ")
  .map((at): Coords => {
    const [lat, lng] = at.split(",").map(Number);
    return { lat, lng };
  });

/** Towns that are closer to the chief town of the wilaya next door. */
const EDGES: [number, Coords][] = [
  [16, { lat: 36.735, lng: 3.31 }], // Rouiba, Réghaïa
  [16, { lat: 36.72, lng: 2.85 }], // Zéralda, Staouéli
  [19, { lat: 36.153, lng: 5.69 }], // El Eulma
  [25, { lat: 36.263, lng: 6.694 }], // El Khroub
  [31, { lat: 35.85, lng: -0.32 }], // Arzew
];

export const isWilaya = (n: unknown): n is number =>
  Number.isInteger(n) && (n as number) >= 1 && (n as number) <= CHIEF_TOWNS.length;

export const centreOf = (n: number): Coords => CHIEF_TOWNS[n - 1];

export const wilayaOf = (n: number): Province => provincesFor("DZ")[n - 1];

/** Its official number, from its own name or from a town in it; null when we do not know it. */
export function wilayaNumber(name: string | null | undefined): number | null {
  const wilaya = name && provinceOfCity("DZ", name);
  if (!wilaya) return null;
  return provincesFor("DZ").findIndex((p) => p.en === wilaya) + 1 || null;
}

/** The wilayas, the closest first. */
export function closestWilayas(at: Coords): number[] {
  const km = CHIEF_TOWNS.map((town) => haversineKm(at, town));
  for (const [n, town] of EDGES) km[n - 1] = Math.min(km[n - 1], haversineKm(at, town));
  return km
    .map((d, i) => ({ d, n: i + 1 }))
    .sort((a, b) => a.d - b.d)
    .map((x) => x.n);
}

export const inAlgeria = ({ lat, lng }: Coords) =>
  lat > 18.9 && lat < 37.5 && lng > -8.8 && lng < 12;

/** Remembered on this device, readable by the server so that the first page is already theirs. */
export const PLACE_COOKIE = "dallty_place";

export function rememberWilaya(n: number) {
  document.cookie = `${PLACE_COOKIE}=${n}; path=/; max-age=31536000; samesite=lax`;
}
