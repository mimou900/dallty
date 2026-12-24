import type { LiveBusiness } from "@/features/business/use-live-businesses";

/** Where the most salons are, each with the photo of one of them. */
export function busiestAreas(salons: LiveBusiness[]) {
  const areas = new Map<
    string,
    { name: string; nameAr: string; state: string; image: string; count: number }
  >();
  for (const b of salons) {
    const name = b.en.area;
    if (!name || !b.cover) continue;
    const known = areas.get(name);
    if (known) known.count += 1;
    else {
      areas.set(name, { name, nameAr: b.ar.area, state: b.state, image: b.cover, count: 1 });
    }
  }
  return [...areas.values()].sort((a, b) => b.count - a.count).slice(0, 6);
}
