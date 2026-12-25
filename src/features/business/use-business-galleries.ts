import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { picture } from "@/lib/pictures";

export type GalleryImage = { id: string; url: string; category: string };

const MAX_PER_CARD = 5;

/** The photos of several salons in one request, at most five each. */
export async function fetchBusinessGalleries(ids: string[]) {
  const { data, error } = await supabase
    .from("business_gallery")
    .select("id, business_id, url, category, sort_order")
    .in("business_id", ids)
    .order("sort_order");
  if (error) throw error;
  const galleries: Record<string, GalleryImage[]> = {};
  for (const row of data ?? []) {
    const list = (galleries[row.business_id] ??= []);
    if (list.length < MAX_PER_CARD) {
      list.push({ id: row.id, url: picture(row.url), category: row.category });
    }
  }
  return galleries;
}

/**
 * The real photos for a page of salon cards, fetched together instead of card by card. Every
 * place that shows a salon goes through here: `businesses.image_url` is often empty, and what is
 * drawn then is only an object, not the salon.
 */
export function useBusinessGalleries(
  businessIds: string[],
  /** Photos the server already sent with the page. */
  seed?: Record<string, GalleryImage[]>,
) {
  const ids = [...new Set(businessIds)].sort();
  const query = useQuery({
    queryKey: ["business-galleries", ids],
    enabled: ids.length > 0,
    staleTime: 5 * 60 * 1000,
    initialData: seed,
    queryFn: () => fetchBusinessGalleries(ids),
  });
  return {
    /** For a card: undefined while loading, so it waits instead of showing the drawn object. */
    imagesOf: (id: string) => (query.isPending ? undefined : (query.data?.[id] ?? [])),
    /** For a small picture: the salon's first photo, or the picture given. */
    photoOf: (id: string, otherwise: string) => query.data?.[id]?.[0]?.url ?? otherwise,
  };
}
