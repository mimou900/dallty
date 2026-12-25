import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import { homeSalons } from "@/features/search/api/marketplace-search.functions";
import type { useUserLocation } from "@/features/search/use-user-location";
import { inAlgeria, rememberWilaya } from "@/features/search/wilaya-places";

export type HomeSalons = Awaited<ReturnType<typeof homeSalons>>;

/** The salons of the homepage: around the visitor, or in the wilaya they picked. */
export function useHomeSalons(geo: ReturnType<typeof useUserLocation>, first: HomeSalons | null) {
  const load = useServerFn(homeSalons);
  const [wilaya, setWilaya] = useState<number>();
  // From abroad, "around me" would be an empty page.
  const near = wilaya === undefined && geo.coords && inAlgeria(geo.coords) ? geo.coords : undefined;

  const query = useQuery({
    queryKey: ["home-salons", wilaya ?? "", near?.lat.toFixed(3), near?.lng.toFixed(3)],
    queryFn: () => load({ data: { wilaya, near } }),
    staleTime: 2 * 60 * 1000,
    placeholderData: keepPreviousData,
    ...(first && wilaya === undefined && !near ? { initialData: first } : {}),
  });

  return {
    ...query,
    choose: (n: number) => {
      rememberWilaya(n);
      setWilaya(n);
    },
  };
}
