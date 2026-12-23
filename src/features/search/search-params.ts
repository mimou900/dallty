import type { LocationSelection } from "@/features/search/components/location-picker-sheet";
import type { ServiceSelection } from "@/features/search/components/service-search-sheet";

/** /search with nothing chosen. Spread it, then override what you need. */
export const DEFAULT_SEARCH = {
  service: "",
  category: "",
  state: "",
  city: "",
  type: "",
  mode: "establishments" as const,
  date: "",
  period: "" as const,
  sort: "best-match" as const,
  price: "" as const,
  gender: "all" as const,
  amenities: "",
  offers: false,
  map: false,
};

export function servicePatch(selection: ServiceSelection | null) {
  if (!selection) return { service: "", category: "" };
  return selection.kind === "category"
    ? { service: "", category: selection.value }
    : { service: selection.value, category: "" };
}

/** Current location never goes in the URL: links get shared, positions should not. */
export function locationPatch(selection: LocationSelection | null) {
  if (selection?.kind !== "place") return { state: "", city: "" };
  return { state: selection.wilaya, city: selection.commune };
}
