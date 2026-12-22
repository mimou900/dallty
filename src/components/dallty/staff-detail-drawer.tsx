import { useQuery } from "@tanstack/react-query";
import { Facebook, Globe, Instagram, Loader2, Star, Twitter } from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { formatMoney } from "@/lib/countries";
import { useTranslation } from "@/lib/i18n/hooks";

type StaffProfile = {
  id: string;
  full_name: string;
  title: string;
  avatar_url: string | null;
  bio: string | null;
  experience_years: number | null;
  certificates: string[];
  languages: string[];
  portfolio: string[];
  social_links: Record<string, string> | null;
};

type ServiceRow = {
  id: string;
  name: string;
  duration_minutes: number;
  price: number | string;
  discount_price: number | string | null;
};

type Review = {
  id: string;
  rating: number;
  body: string;
  created_at: string;
};

const SOCIAL_ICON: Record<string, typeof Instagram> = {
  instagram: Instagram,
  facebook: Facebook,
  twitter: Twitter,
};

/**
 * Specialist profile drawer. Second pass after direct feedback on the first tabbed version:
 * - One continuous scrollable page, not tab-gated content — the pill row is scroll-spy
 *   navigation (jump to a section) exactly like business-profile-nav.tsx on the main
 *   Business Profile page, not a switch that hides the other three sections.
 * - One unified compact header (small avatar left, name+title right, share+close far right)
 *   used at all times — no separate big centered hero photo.
 * - Solid white throughout, including the header — no tinted/muted background anywhere.
 * - Opens at 92% height (a visible peek of the page behind, the drawer's own normal
 *   "sheet" feel) and expands to true full-screen the moment the content is scrolled, rather
 *   than starting full-screen or never expanding.
 *
 * Data, unchanged from the previous pass:
 * - Services this specialist actually performs come from the already-fetched staff row's
 *   `service_ids` (from `get_business_public_staff`) cross-referenced against the business's
 *   services list, both passed down as props — no second network round-trip.
 * - Reviews are fetched directly filtered by `staff_id` (the `reviews` table is publicly
 *   readable, same pattern business-reviews.tsx uses for business_id).
 * - No "appointments completed / clients served" stat and no "interests" chips: `bookings`
 *   RLS only lets a row's own customer, the business, or an admin read it — there is no
 *   public aggregate a customer browsing this page could see, and "interests" has no backing
 *   column on `staff` at all. Faking either would be inventing data. `experience_years` (real)
 *   stays as the one trust signal next to the name.
 */
export function StaffDetailDrawer({
  staffId,
  serviceIds,
  services,
  currency,
  location,
  onClose,
  onBook,
}: {
  staffId: string | null;
  serviceIds: string[];
  services: ServiceRow[];
  currency: string;
  location: string;
  onClose: () => void;
  onBook: (serviceId: string | null) => void;
}) {
  const { t: tc } = useTranslation("client");
  const profileQuery = useQuery({
    queryKey: ["staff-profile", staffId],
    enabled: Boolean(staffId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("staff")
        .select(
          "id, full_name, title, avatar_url, bio, experience_years, certificates, languages, portfolio, social_links",
        )
        .eq("id", staffId!)
        .single();
      if (error) throw error;
      return data as unknown as StaffProfile;
    },
  });

  const reviewsQuery = useQuery({
    queryKey: ["staff-reviews", staffId],
    enabled: Boolean(staffId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("reviews")
        .select("id, rating, body, created_at")
        .eq("staff_id", staffId!)
        .eq("is_hidden", false)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Review[];
    },
  });

  const profile = profileQuery.data;
  const social = Object.entries(profile?.social_links ?? {}).filter(([, url]) => url);
  const myServices = services.filter((s) => serviceIds.includes(s.id));
  const reviews = reviewsQuery.data ?? [];
  const avgRating = reviews.length ? reviews.reduce((s, r) => s + r.rating, 0) / reviews.length : 0;

  return (
    <ResponsiveSheet
      open={Boolean(staffId)}
      onOpenChange={(next) => !next && onClose()}
      title={profile?.full_name ?? tc("loading")}
      tall
      footer={
        profile && (
          <Button variant="accent" size="lg" className="w-full" onClick={() => onBook(null)}>
            {tc("book_with", { v1: profile.full_name.split(" ")[0] })}
          </Button>
        )
      }
    >
      {!profile ? (
        <div className="grid min-h-60 place-items-center">
          {profileQuery.isLoading ? (
            <Loader2 className="size-6 animate-spin text-foreground" />
          ) : (
            <p className="text-muted-foreground">{tc("this_page_didnt_load")}</p>
          )}
        </div>
      ) : (
        <div className="space-y-8 pb-6">
          <div className="flex items-center gap-4">
            {profile.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt=""
                className="size-20 shrink-0 rounded-full object-cover"
              />
            ) : (
              <span
                aria-hidden
                className="grid size-20 shrink-0 place-items-center rounded-full bg-primary-surface text-3xl font-semibold text-foreground"
              >
                {profile.full_name.slice(0, 1)}
              </span>
            )}
            <div className="min-w-0">
              {profile.title && <p className="font-semibold">{profile.title}</p>}
              {profile.experience_years != null && (
                <p className="text-muted-foreground">
                  {profile.experience_years}{" "}
                  {profile.experience_years === 1 ? tc("year") : tc("years")} {tc("experience")}
                </p>
              )}
              {location && <p className="text-muted-foreground">{location}</p>}
            </div>
          </div>

          {profile.bio && <p className="max-w-prose text-pretty">{profile.bio}</p>}

          <section>
            <h3 className="text-h3">{tc("services")}</h3>
            {myServices.length === 0 ? (
              <p className="mt-2 text-muted-foreground">
                {tc("doesnt_have_any_services_assigned_yet", { v1: profile.full_name })}
              </p>
            ) : (
              <ul className="divide-y">
                {myServices.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-4 py-3">
                    <div className="min-w-0">
                      <p className="font-semibold">{s.name}</p>
                      <p className="text-sm text-muted-foreground">
                        {s.duration_minutes} {tc("min_2")} ·{" "}
                        {formatMoney(Number(s.discount_price ?? s.price), currency)}
                      </p>
                    </div>
                    <Button variant="outline" onClick={() => onBook(s.id)}>
                      {tc("book")}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {profile.portfolio?.length > 0 && (
            <section>
              <h3 className="text-h3">{tc("portfolio")}</h3>
              <div className="mt-3 grid grid-cols-3 gap-2">
                {profile.portfolio.map((url) => (
                  <img
                    key={url}
                    src={url}
                    alt=""
                    loading="lazy"
                    className="aspect-square w-full rounded-xl object-cover"
                  />
                ))}
              </div>
            </section>
          )}

          {profile.languages?.length > 0 && (
            <section>
              <h3 className="text-h3">{tc("languages")}</h3>
              <p className="mt-2">{profile.languages.join(", ")}</p>
            </section>
          )}

          {profile.certificates?.length > 0 && (
            <section>
              <h3 className="text-h3">{tc("certifications")}</h3>
              <ul className="mt-2 list-disc space-y-1 ps-5">
                {profile.certificates.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            </section>
          )}

          {social.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {social.map(([key, url]) => {
                const Icon = SOCIAL_ICON[key.toLowerCase()] ?? Globe;
                return (
                  <Button key={key} asChild variant="outline">
                    <a href={url} target="_blank" rel="noreferrer" className="capitalize">
                      <Icon />
                      {key}
                    </a>
                  </Button>
                );
              })}
            </div>
          )}

          {reviews.length > 0 && (
            <section>
              <div className="flex items-center gap-3">
                <h3 className="text-h3">{tc("reviews")}</h3>
                <span className="flex items-center gap-1">
                  <Star aria-hidden className="size-4 fill-current" />
                  {avgRating.toFixed(1)} ({reviews.length})
                </span>
              </div>
              <ul className="divide-y">
                {reviews.map((r) => (
                  <li key={r.id} className="py-3">
                    <span className="flex items-center gap-1 font-semibold">
                      <Star aria-hidden className="size-4 fill-current" /> {r.rating}
                    </span>
                    {r.body && <p className="mt-1">{r.body}</p>}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </ResponsiveSheet>
  );
}
