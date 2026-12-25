import { propForCategory } from "@/components/shared/prop-image";
import { picture } from "@/lib/pictures";

export const CARD_SIZES = "(min-width: 1024px) 300px, (min-width: 640px) 46vw, 90vw";

/** The stock category photos ship in three sizes; salons' own photos do not. */
export function stockSources(url: string, sizes: string) {
  const stock = url.match(/\/salons\/(hair|barber|nails|spa)\.jpg$/)?.[1];
  if (!stock) return { src: picture(url) };
  return {
    src: picture(`/salons/${stock}-640.webp`),
    srcSet: [480, 640, 960].map((w) => `${picture(`/salons/${stock}-${w}.webp`)} ${w}w`).join(", "),
    sizes,
  };
}

/** A salon without a photo gets the object of its service. Never a photo of another place:
 *  people would take it for the real one. */
export function coverFor(businessType: string | null | undefined): string {
  return picture(`/salons/cover-${propForCategory(businessType ?? "")}.webp`);
}

/** Shown whole on its own pink (#ffe3f7), never cropped like a photo. */
export function isCover(src: string): boolean {
  return src.includes("/salons/cover-");
}
