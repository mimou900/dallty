import type { ProfilePhoto } from "@/features/business/use-business-gallery";

/** A before-and-after pair is two photos, before first. */
export function slidesOf(photos: ProfilePhoto[], reversed = false): ProfilePhoto[] {
  const slides = photos.flatMap((p) =>
    p.before ? [{ ...p, src: p.before, before: undefined }, p] : [p],
  );
  return reversed ? slides.reverse() : slides;
}

/** Where to open: on the tapped photo, on its "before" when it is a pair. */
export function startOf(slides: ProfilePhoto[], id: string | undefined): number {
  const own = slides.filter((s) => s.id === id);
  const first = own.find((s) => !s.before) ?? own[0];
  return first ? slides.indexOf(first) : 0;
}
