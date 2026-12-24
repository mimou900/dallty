import { useQuery } from "@tanstack/react-query";

import { supabase } from "@/integrations/supabase/client";
import { signedUrl } from "@/lib/storage";

export type ProfilePhoto = { id: string; src: string; caption: string | null; before?: string };

/** A salon's photos with ready-to-show addresses, shared by the top of the
 *  page and the photo section. Signed links last an hour, so refresh sooner. */
export function useBusinessGallery(businessId: string | undefined) {
  return useQuery({
    queryKey: ["business-gallery", businessId],
    enabled: Boolean(businessId),
    staleTime: 30 * 60_000,
    queryFn: () => fetchGallery(businessId!),
  });
}

export async function fetchGallery(businessId: string): Promise<ProfilePhoto[]> {
  const { data, error } = await supabase
    .from("business_gallery")
    .select("id, url, caption, before_url")
    .eq("business_id", businessId)
    .order("sort_order");
  if (error) throw error;
  return Promise.all(
    data.map(async (row) => ({
      id: row.id,
      caption: row.caption,
      src: (await signedUrl("review-photos", row.url)) ?? row.url,
      before: row.before_url
        ? ((await signedUrl("review-photos", row.before_url)) ?? undefined)
        : undefined,
    })),
  );
}
