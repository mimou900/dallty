export const CARD_SIZES = "(min-width: 1024px) 300px, (min-width: 640px) 46vw, 90vw";

/** The stock category photos ship in three sizes; salons' own photos do not. */
export function stockSources(url: string, sizes: string) {
  const stock = url.match(/^\/salons\/(hair|barber|nails|spa)\.jpg$/)?.[1];
  if (!stock) return { src: url };
  return {
    src: `/salons/${stock}-640.webp`,
    srcSet: [480, 640, 960].map((w) => `/salons/${stock}-${w}.webp ${w}w`).join(", "),
    sizes,
  };
}
