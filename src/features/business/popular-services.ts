import { supabase } from "@/integrations/supabase/client";

/** A salon's services, the most booked first. Only the order is public, never the numbers. */
export async function popularServices(businessId: string): Promise<string[]> {
  const { data, error } = await supabase.rpc("popular_services", { _business_id: businessId });
  return error ? [] : (data ?? []);
}

/** The most booked first; the others keep their order after them. */
export function byPopularity<T extends { id: string }>(services: T[], popular: string[]) {
  const rank = new Map(popular.map((id, i) => [id, i]));
  return services
    .map((s) => ({ ...s, popularity: rank.get(s.id) }))
    .sort((a, b) => (a.popularity ?? popular.length) - (b.popularity ?? popular.length));
}
