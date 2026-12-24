import { createFileRoute, notFound, redirect, useRouter } from "@tanstack/react-router";
import { Phone } from "@/components/icons";
import { formatMoney, formatInTimezone } from "@/lib/countries";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { BottomNav } from "@/components/shared/bottom-nav";
import { useTranslation } from "@/lib/i18n/hooks";
import { StickyBook } from "@/features/business/components/profile-kit";
import { BookingDone } from "@/features/booking/components/booking-done";
import { propForConfirmed } from "@/components/shared/prop-image";
import { profileHead } from "@/features/business/public-profile";
import { BusinessPageSkeleton } from "@/components/shared/skeletons";
import { useLocale } from "@/lib/i18n";
import { fetchBusiness } from "@/features/business/fetch-business";
import { BusinessProblem } from "@/features/business/components/business-problem";
import type { BusinessPageSearch } from "@/features/booking/booking-steps";
import { useBookingFlow } from "@/features/booking/use-booking-flow";
import { LeaveBookingDialog } from "@/features/booking/components/leave-booking-dialog";
import { BusinessPageHeader } from "@/features/business/components/business-page-header";
import { BusinessOverview } from "@/features/business/components/business-overview";
import { BookingGate } from "@/features/booking/components/booking-gate";
import { BranchStep } from "@/features/booking/components/branch-step";
import { BookingProgress } from "@/features/booking/components/booking-progress";
import { ServiceStep } from "@/features/booking/components/service-step";
import { SpecialistStep } from "@/features/booking/components/specialist-step";
import { DateStep } from "@/features/booking/components/date-step";
import { TimeStep } from "@/features/booking/components/time-step";
import { CustomerStep } from "@/features/booking/components/customer-step";
import { ConfirmStep } from "@/features/booking/components/confirm-step";
import { BookingActionBar } from "@/features/booking/components/booking-action-bar";

export const Route = createFileRoute("/business/$businessSlug")({
  staleTime: 60_000,
  // Loaded on the server so a shared link shows the salon's real name and
  // photo, and the page arrives with content instead of a loading screen.
  loader: async ({ params }) => {
    let business: Awaited<ReturnType<typeof fetchBusiness>>;
    try {
      business = await fetchBusiness(params.businessSlug);
    } catch {
      return { business: undefined }; // The page retries and shows its own error.
    }
    if (business) return { business };

    const { data: retired } = await supabase
      .from("business_slug_redirects")
      .select("business_id")
      .eq("old_slug", params.businessSlug)
      .maybeSingle();
    if (!retired) throw notFound();
    const { data: current } = await supabase
      .from("businesses")
      .select("slug")
      .eq("id", retired.business_id)
      .maybeSingle();
    if (!current) throw notFound();
    await supabase.rpc("bump_slug_redirect_hit", { _old_slug: params.businessSlug });
    throw redirect({
      to: "/business/$businessSlug",
      params: { businessSlug: current.slug },
      statusCode: 301,
    });
  },
  validateSearch: (search: Record<string, unknown>): BusinessPageSearch => ({
    book: search.book === true || search.book === "true" ? true : undefined,
    tab:
      search.tab === "overview" || search.tab === "book" || search.tab === "reviews"
        ? search.tab
        : undefined,
    // "Book again" from a past appointment (see bookings.tsx) — pre-selects the same
    // service/specialist, never trusted further than that: the normal Service/Specialist
    // steps still just highlight whichever of these matches a real, currently-bookable
    // option, so a stale or deleted id from an old booking silently falls back to no
    // selection instead of ever being sent straight to the server.
    service: typeof search.service === "string" ? search.service : undefined,
    staff: typeof search.staff === "string" ? search.staff : undefined,
  }),
  errorComponent: ShopError,
  notFoundComponent: () => <BusinessProblem reason="gone" />,
  head: ({ loaderData, match }) => {
    const b = loaderData?.business;
    if (!b) return { meta: [{ title: "Dallty" }] };
    const { lang } = match.context;
    const name = (lang === "ar" && b.name_ar) || b.name;
    const area = (lang === "ar" && b.area_ar) || b.area;
    return profileHead({
      lang,
      title: [name, area].filter(Boolean).join(" · "),
      description: (lang === "ar" && b.description_ar) || b.description,
      image: b.cover_url ?? b.image_url ?? b.logo_url,
      path: `/business/${b.slug}`,
      jsonLd: {
        "@type": "HealthAndBeautyBusiness",
        name: b.name,
        priceRange: b.price_range || undefined,
        address: {
          "@type": "PostalAddress",
          streetAddress: b.address ?? undefined,
          addressLocality: b.city,
          addressCountry: b.country_code,
        },
        ...(b.review_count > 0 && {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: Number(b.rating),
            reviewCount: b.review_count,
          },
        }),
      },
    });
  },
  component: BusinessPage,
});

function ShopError() {
  const router = useRouter();
  return <BusinessProblem reason="error" onRetry={() => void router.invalidate()} />;
}

function BusinessPage() {
  const { t: tc } = useTranslation("client");
  const { lang } = useLocale();
  const { t } = useTranslation("common");
  const { businessSlug } = Route.useParams();
  const flow = useBookingFlow(businessSlug, Route.useSearch(), Route.useLoaderData().business);
  const {
    tab,
    step,
    slot,
    businessQuery,
    business,
    selectedBranchId,
    needsBranchChoice,
    branchId,
    activeBranch,
    fromPrice,
    service,
    staffMember,
    basePrice,
    promo,
    bookingResult,
    bookingPhase,
    startBooking,
    gate,
    currency,
    businessTz,
    callNumber,
  } = flow;

  // Never leave a blank page: a missing or failed shop gets its own screen. A refresh that fails
  // while the shop is already on screen changes nothing.
  if (businessQuery.isError && !business) {
    return <BusinessProblem reason="error" onRetry={() => void businessQuery.refetch()} />;
  }
  if (businessQuery.isSuccess && !business) {
    return <BusinessProblem reason="gone" />;
  }

  return (
    <div className="relative min-h-dvh pb-nav-safe lg:pb-12">
      <LeaveBookingDialog flow={flow} />
      {bookingPhase === "success" && bookingResult && (
        <BookingDone
          bookingId={bookingResult.id}
          status={bookingResult.status}
          reference={bookingResult.reference}
          service={[service?.name, staffMember?.full_name].filter(Boolean).join(" · ")}
          when={
            slot
              ? formatInTimezone(
                  slot,
                  businessTz,
                  {
                    weekday: "long",
                    day: "numeric",
                    month: "long",
                    hour: "2-digit",
                    minute: "2-digit",
                    hour12: false,
                  },
                  lang,
                )
              : ""
          }
          place={[business?.name, activeBranch?.address ?? business?.address]
            .filter(Boolean)
            .join(", ")}
          price={formatMoney(promo ? promo.final : basePrice, currency, lang)}
          confirmedProp={propForConfirmed({
            category: service?.category,
            salonType: business?.business_type,
            amenities: business?.amenities,
          })}
        />
      )}

      <BusinessPageHeader flow={flow} />

      <main className={`mx-auto px-4 sm:px-6 ${tab === "book" ? "max-w-3xl" : "max-w-7xl"}`}>
        {businessQuery.isLoading && (
          <div className="mt-6" aria-busy="true">
            <BusinessPageSkeleton />
          </div>
        )}
        {tab !== "book" && business && <BusinessOverview flow={flow} />}

        {gate && <BookingGate flow={flow} />}

        {tab === "book" && !gate && needsBranchChoice && !selectedBranchId && (
          <BranchStep flow={flow} />
        )}

        {tab === "book" && !gate && (branchId || !needsBranchChoice) && (
          <>
            <BookingProgress flow={flow} />

            {/* Step 1 — service */}
            {step === 0 && <ServiceStep flow={flow} />}

            {/* Step 2 — specialist */}
            {step === 1 && <SpecialistStep flow={flow} />}

            {/* Step 3 — date */}
            {step === 2 && <DateStep flow={flow} />}

            {/* Step 4 — time */}
            {step === 3 && <TimeStep flow={flow} />}

            {/* Step 5 — customer information */}
            {step === 4 && <CustomerStep flow={flow} />}

            {/* Step 6 — check and confirm. Paying happens at the salon, so it is a line
                here and not a step of its own. A deposit is information only: the amount is
                always resolved server-side at confirm time. */}
            {step === 5 && <ConfirmStep flow={flow} />}
          </>
        )}
      </main>

      {/* Sticky action bar — hidden once the full-screen success takeover fires */}
      {tab === "book" && !gate && !bookingResult && (branchId || !needsBranchChoice) && (
        <BookingActionBar flow={flow} />
      )}

      {tab !== "book" && callNumber && (
        <StickyBook aboveNav>
          <Button asChild variant="lime" size="lg">
            <a href={`tel:${callNumber}`}>
              <Phone />
              {tc("call")}
            </a>
          </Button>
        </StickyBook>
      )}

      {/* Phones and tablets: the one main action, always in reach above the nav. */}
      {tab !== "book" && fromPrice != null && (
        <StickyBook aboveNav>
          <Button variant="lime" size="lg" onClick={startBooking}>
            {tc("book_now")}
          </Button>
        </StickyBook>
      )}

      {tab !== "book" && (
        <BottomNav
          tabs={[
            t("nav.home"),
            t("nav.search"),
            t("nav.bookings"),
            t("nav.favorites"),
            t("nav.profile"),
          ]}
        />
      )}
    </div>
  );
}
