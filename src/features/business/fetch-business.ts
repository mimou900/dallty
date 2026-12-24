import { supabase } from "@/integrations/supabase/client";

const BUSINESS_COLUMNS =
  "id, owner_id, name, name_ar, description, description_ar, area, area_ar, city, image_url, rating, review_count, price_range, distance_km, opens_at, closes_at, instant_booking, is_active, created_at, amenities, languages, awards, certifications, brands, cancellation_policy, cancellation_policy_ar, house_rules, house_rules_ar, owner_story, owner_story_ar, faq, video_tour_url, instagram_url, tiktok_url, address, status, business_type, categories, website_url, facebook_url, country, district, postal_code, maps_url, employee_count, branch_count, logo_url, cover_url, is_listed, is_verified, country_code, currency, timezone, require_deposit, deposit_percent, slug, phone, booking_confirmation" as const;

export async function fetchBusiness(slug: string) {
  const { data, error } = await supabase
    .from("businesses")
    .select(BUSINESS_COLUMNS)
    .eq("slug", slug)
    // The page asks again by itself; doing it here too would hide the "try again" screen for long.
    .retry(false)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export type Business = NonNullable<Awaited<ReturnType<typeof fetchBusiness>>>;
