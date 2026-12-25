import { useInfiniteQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";

import type { Coords } from "@/features/search/distance";
import { sureFirst, type Who } from "@/features/business/audience";
import { searchBusinesses } from "@/features/search/api/marketplace-search.functions";
import {
  mapSearchRowToLiveBusiness,
  type LiveBusiness,
} from "@/features/business/use-live-businesses";

export type ServerSort = "relevance" | "distance" | "rating";

export type SearchResultsParams = {
  countryCode: string;
  query?: string;
  category?: string;
  city?: string;
  /** Around the visitor, or one wilaya. Neither: the place the server knows them by. */
  near?: Coords;
  wilaya?: number;
  instantOnly?: boolean;
  verifiedOnly?: boolean;
  sort: ServerSort;
  /** Women's or men's salons first in each page. Hiding the others is the page's job. */
  who?: Who;
  pageSize?: number;
  /** The first page, when the server already fetched it for exactly these params. */
  firstPage?: Awaited<ReturnType<typeof searchBusinesses>> | null;
};

type Cursor = { score: number; id: string } | null;

/**
 * Search redesign §19/§20 — real cursor-paginated infinite loading, built on
 * `searchBusinesses`'s cursor logic (already correct, just never wired to a
 * UI before this). `useInfiniteQuery` is already available (React Query is a
 * dependency) but unused anywhere else in the app until now.
 */
export function useSearchResults(params: SearchResultsParams) {
  const search = useServerFn(searchBusinesses);
  const pageSize = params.pageSize ?? 16;

  const infinite = useInfiniteQuery({
    queryKey: [
      "search-results",
      params.countryCode,
      params.query ?? "",
      params.category ?? "",
      params.city ?? "",
      params.near ? `${params.near.lat.toFixed(3)},${params.near.lng.toFixed(3)}` : "",
      params.wilaya ?? "",
      Boolean(params.instantOnly),
      Boolean(params.verifiedOnly),
      params.sort,
      pageSize,
    ],
    initialPageParam: null as Cursor,
    queryFn: async ({ pageParam }: { pageParam: Cursor }) => {
      const { results, ...page } = await search({
        data: {
          countryCode: params.countryCode,
          query: params.query || undefined,
          category: params.category || undefined,
          city: params.city || undefined,
          near: params.near,
          wilaya: params.wilaya,
          instantOnly: params.instantOnly,
          verifiedOnly: params.verifiedOnly,
          sort: params.sort,
          cursorScore: pageParam?.score,
          cursorId: pageParam?.id,
          limit: pageSize,
        },
      });
      return { ...page, results: results.map(mapSearchRowToLiveBusiness) };
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor,
    staleTime: 2 * 60 * 1000,
    ...(params.firstPage && !params.near
      ? {
          initialData: {
            pages: [
              {
                ...params.firstPage,
                results: params.firstPage.results.map(mapSearchRowToLiveBusiness),
              },
            ],
            pageParams: [null],
          },
        }
      : {}),
  });

  const businesses: LiveBusiness[] =
    infinite.data?.pages.flatMap((p) =>
      params.sort === "relevance" ? sureFirst(p.results, params.who ?? "all") : p.results,
    ) ?? [];
  const { place, tooMany } = infinite.data?.pages[0] ?? {};
  return { ...infinite, businesses, place, tooMany: Boolean(tooMany) };
}
