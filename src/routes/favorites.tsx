import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";

import { formatMoney } from "@/lib/countries";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, ServiceTile } from "@/components/shared/tiles";
import { useAuth } from "@/features/auth/use-auth";
import { FavoriteButton, useFavorites } from "@/features/business/components/favorite-button";
import { ClientShell } from "@/components/shared/client-shell";
import { useBusinessGalleries } from "@/features/business/use-business-galleries";
import { audienceOf } from "@/features/business/audience";
import { AudienceBadge } from "@/features/business/components/audience-badge";
import { coverFor } from "@/features/business/stock-photo";
import { EmptyState } from "@/components/shared/empty-state";
import { LoggedOutCard } from "@/features/auth/components/logged-out-card";
import { Skeleton } from "@/components/shared/skeleton";
import { Button } from "@/components/ui/button";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { proParam } from "@/features/business/public-profile";
import { Star } from "@/components/icons";
import { DEFAULT_SEARCH } from "@/features/search/search-params";

// Intentionally NOT nested under `_authenticated` — a signed-out visitor
// sees this page's own logged-out state instead of being redirected
// straight to `/auth` (see LoggedOutCard's doc comment).
export const Route = createFileRoute("/favorites")({
  head: () => ({
    meta: [
      { title: "Saved salons | Dallty" },
      {
        name: "description",
        content:
          "All the salons, specialists and services you've saved on Dallty, plus the places you viewed recently.",
      },
      { property: "og:title", content: "Saved salons | Dallty" },
      {
        property: "og:description",
        content: "Your saved salons, specialists and services on Dallty.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: FavoritesPage,
});

function FavoritesPage() {
  const { t: tc } = useTranslation("client");
  const { lang } = useLocale();
  const { user, loading: authLoading } = useAuth();
  const { t } = useTranslation("marketplace");
  const favorites = useFavorites();
  const rows = favorites.data ?? [];

  const businessIds = rows.filter((r) => r.kind === "business").map((r) => r.target_id);
  const staffIds = rows.filter((r) => r.kind === "staff").map((r) => r.target_id);
  const serviceIds = rows.filter((r) => r.kind === "service").map((r) => r.target_id);

  const businessesQuery = useQuery({
    queryKey: ["fav-businesses", businessIds],
    enabled: businessIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("businesses")
        .select(
          "id, name, slug, area, city, business_type, categories, amenities, image_url, rating, review_count, price_range",
        )
        .in("id", businessIds);
      if (error) throw error;
      return data;
    },
  });

  const staffQuery = useQuery({
    queryKey: ["fav-staff", staffIds],
    enabled: staffIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("staff")
        .select("id, full_name, title, avatar_url, business_id, businesses(slug)")
        .in("id", staffIds);
      if (error) throw error;
      return data;
    },
  });

  const servicesQuery = useQuery({
    queryKey: ["fav-services", serviceIds],
    enabled: serviceIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("services")
        .select(
          "id, name, category, price, discount_price, duration_minutes, business_id, businesses(currency, slug)",
        )
        .in("id", serviceIds);
      if (error) throw error;
      return data;
    },
  });

  const recentQuery = useQuery({
    queryKey: ["recently-viewed", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("recently_viewed")
        .select(
          "business_id, viewed_at, businesses(id, name, slug, area, business_type, image_url, rating)",
        )
        .eq("user_id", user!.id)
        .order("viewed_at", { ascending: false })
        .limit(8);
      if (error) throw error;
      return data;
    },
  });

  const galleries = useBusinessGalleries([
    ...businessIds,
    ...(recentQuery.data ?? []).map((row) => row.business_id),
  ]);

  const empty =
    !favorites.isLoading && !businessIds.length && !staffIds.length && !serviceIds.length;

  // Covers both the initial favorites-rows fetch and the per-kind fetches that follow it —
  // each only "counts" while its own ids are non-empty, since a kind with zero saved ids
  // never queries at all (see each query's `enabled`) and should never block on it.
  const loading =
    favorites.isLoading ||
    (businessIds.length > 0 && businessesQuery.isLoading) ||
    (staffIds.length > 0 && staffQuery.isLoading) ||
    (serviceIds.length > 0 && servicesQuery.isLoading);

  // This route is deliberately NOT nested under `_authenticated` (see the
  // route comment above) so a signed-out visitor sees this page's own
  // logged-out state instead of being bounced straight to `/auth`.
  // `favorites`/`recentQuery` both stay `enabled: Boolean(user)` internally,
  // so without this branch a signed-out visitor would see `loading` stuck
  // true forever (a disabled query never leaves "pending") instead of the
  // logged-out card.
  if (authLoading) {
    return (
      <ClientShell title={t("saved_title")}>
        <div className="grid grid-cols-1 min-w-0 gap-3 sm:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex min-w-0 items-center gap-3 rounded-3xl glass p-3">
              <Skeleton variant="image" className="size-16 shrink-0 rounded-2xl" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton variant="text" className="h-3.5 w-3/5" />
                <Skeleton variant="text" className="w-2/5" />
              </div>
              <Skeleton variant="circle" className="size-10 shrink-0 rounded-2xl" />
            </div>
          ))}
        </div>
      </ClientShell>
    );
  }
  if (!user) {
    return (
      <ClientShell title={t("saved_title")}>
        <LoggedOutCard
          prop="no-saved"
          title={t("saved_signed_out_title")}
          subtitle={t("saved_signed_out_sub")}
          nextPath="/favorites"
        />
      </ClientShell>
    );
  }

  return (
    <ClientShell title={t("saved_title")}>
      {loading && !empty && (
        <div className="grid grid-cols-1 min-w-0 gap-3 sm:grid-cols-2">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="flex min-w-0 items-center gap-3 rounded-3xl glass p-3">
              <Skeleton variant="image" className="size-16 shrink-0 rounded-2xl" />
              <div className="min-w-0 flex-1 space-y-2">
                <Skeleton variant="text" className="h-3.5 w-3/5" />
                <Skeleton variant="text" className="w-2/5" />
              </div>
              <Skeleton variant="circle" className="size-10 shrink-0 rounded-2xl" />
            </div>
          ))}
        </div>
      )}

      {empty && (
        <EmptyState
          prop="no-saved"
          title={t("saved_empty_title")}
          subtitle={t("saved_empty_sub")}
          action={
            <Button asChild variant="lime" size="lg">
              <Link to="/search" search={DEFAULT_SEARCH}>
                {t("search_prompt")}
              </Link>
            </Button>
          }
        />
      )}

      {businessesQuery.data?.length ? (
        <section className="mb-8">
          <h2 className="text-h3">{t("saved_salons")}</h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {businessesQuery.data.map((business) => (
              <div
                key={business.id}
                className="flex min-w-0 items-center gap-3 rounded-3xl glass p-3"
              >
                <Link
                  to="/business/$businessSlug"
                  params={{ businessSlug: business.slug }}
                  className="flex min-w-0 flex-1 items-center gap-3"
                >
                  <img
                    src={galleries.photoOf(
                      business.id,
                      business.image_url ?? coverFor(business.business_type),
                    )}
                    alt={business.name}
                    loading="lazy"
                    className="size-16 rounded-2xl object-cover"
                  />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{business.name}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {business.area}
                      {business.city && business.city !== business.area
                        ? `, ${business.city}`
                        : ""}{" "}
                      ·{" "}
                      <Star
                        aria-hidden
                        weight="fill"
                        className="inline size-3.5 align-[-2px] text-gold"
                      />{" "}
                      {Number(business.rating).toFixed(1)}
                    </span>
                    <AudienceBadge audience={audienceOf(business)} className="mt-1" />
                  </span>
                </Link>
                <FavoriteButton kind="business" targetId={business.id} label={business.name} />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {staffQuery.data?.length ? (
        <section className="mb-8">
          <h2 className="text-h3">{t("saved_specialists")}</h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {staffQuery.data.map((member) => (
              <div
                key={member.id}
                className="flex min-w-0 items-center gap-3 rounded-3xl glass p-3"
              >
                <Link
                  to="/pro/$proId"
                  params={{ proId: proParam(member.full_name, member.id) }}
                  className="flex min-w-0 flex-1 items-center gap-3"
                >
                  <Avatar name={member.full_name} photo={member.avatar_url} />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{member.full_name}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {member.title}
                    </span>
                  </span>
                </Link>
                <FavoriteButton kind="staff" targetId={member.id} label={member.full_name} />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {servicesQuery.data?.length ? (
        <section className="mb-8">
          <h2 className="text-h3">{t("saved_services")}</h2>
          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {servicesQuery.data.map((service) => (
              <div
                key={service.id}
                className="flex min-w-0 items-center gap-3 rounded-3xl glass p-3"
              >
                <Link
                  to="/business/$businessSlug"
                  params={{
                    businessSlug:
                      (service as { businesses?: { slug?: string } }).businesses?.slug ?? "",
                  }}
                  className="flex min-w-0 flex-1 items-center gap-3"
                >
                  <ServiceTile category={service.category} />
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{service.name}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {tc("min_3", {
                        v1: service.duration_minutes,
                        v2: formatMoney(
                          service.discount_price ?? service.price,
                          (service as { businesses?: { currency?: string } }).businesses?.currency,
                          lang,
                        ),
                      })}
                    </span>
                  </span>
                </Link>
                <FavoriteButton kind="service" targetId={service.id} label={service.name} />
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {recentQuery.data?.length ? (
        <section className="mb-8">
          <h2 className="text-h3">{t("saved_recent")}</h2>
          <div className="mt-3 flex gap-3 overflow-x-auto pb-2">
            {recentQuery.data.map((row) => {
              const business = row.businesses as {
                id: string;
                name: string;
                slug: string;
                area: string;
                image_url: string | null;
                business_type: string | null;
              } | null;
              if (!business) return null;
              return (
                <Link
                  key={business.id}
                  to="/business/$businessSlug"
                  params={{ businessSlug: business.slug }}
                  className="w-40 shrink-0 rounded-3xl glass p-3"
                >
                  <img
                    src={galleries.photoOf(
                      business.id,
                      business.image_url ?? coverFor(business.business_type),
                    )}
                    alt={business.name}
                    loading="lazy"
                    className="h-24 w-full rounded-2xl object-cover"
                  />
                  <p className="mt-2 truncate font-semibold">{business.name}</p>
                  <p className="truncate text-sm text-muted-foreground">{business.area}</p>
                </Link>
              );
            })}
          </div>
        </section>
      ) : null}
    </ClientShell>
  );
}
