import { formatMoney } from "@/lib/countries";
import { useAuth } from "@/features/auth/use-auth";
import { Button } from "@/components/ui/button";
import { useTranslation } from "@/lib/i18n/hooks";
import { BusinessReviews } from "@/features/business/components/business-reviews";
import {
  BusinessGallery,
  BusinessIdentity,
  OpenNow,
} from "@/features/business/components/business-profile-hero";
import { BusinessInfo, type BusinessDetails } from "@/features/business/components/business-about";
import { BusinessTeam } from "@/features/business/components/business-team";
import {
  MadeWithDallty,
  PhotoGrid,
  ProfileNav,
  ProfileSection,
  RatingLine,
  ServiceList,
  type ProfileService,
} from "@/features/business/components/profile-kit";
import { useCategories } from "@/lib/reference-data";
import { useLocale } from "@/lib/i18n";
import { isSalonCalendar } from "@/features/booking/any-specialist";
import type { BookingFlow } from "@/features/booking/use-booking-flow";

export function BusinessOverview({ flow }: { flow: BookingFlow }) {
  const { user } = useAuth();
  const { data: categories } = useCategories();
  const { t: tc } = useTranslation("client");
  const { lang } = useLocale();
  const {
    business,
    branchHoursQuery,
    notJoined,
    canBook,
    sections,
    servicesQuery,
    selectService,
    setTab,
    staffQuery,
    staffRatings,
    photos,
    activeBranch,
    fromPrice,
    startBooking,
  } = flow;

  if (!business) return null;

  const at =
    activeBranch?.latitude != null && activeBranch.longitude != null
      ? { lat: Number(activeBranch.latitude), lng: Number(activeBranch.longitude) }
      : null;
  const team = (staffQuery.data ?? []).filter((m) => !isSalonCalendar(m, business.name));

  return (
    <div className="pb-24 lg:pb-0">
      <BusinessGallery business={business} />
      <div className="grid grid-cols-1 items-start gap-12 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 pb-14">
          <BusinessIdentity
            business={business}
            categories={categories ?? []}
            hours={branchHoursQuery.data}
            notJoined={notJoined}
            at={at}
          />
          {/* Two sections need no menu: the services are right here. */}
          <div className="mb-3 mt-4">
            {sections.length > 2 && <ProfileNav sections={sections} />}
          </div>
          <div className="space-y-14">
            {(!notJoined || canBook || servicesQuery.isLoading) && (
              <ProfileSection id="services" title={tc("services_prices")} quiet>
                {servicesQuery.data?.length ? (
                  <ServiceList
                    services={servicesQuery.data as ProfileService[]}
                    currency={business.currency}
                    published={notJoined}
                    renderBook={(s, label) => (
                      <Button
                        aria-label={label}
                        onClick={() => {
                          selectService(s.id);
                          setTab("book");
                          window.scrollTo({ top: 0 });
                        }}
                      >
                        {tc("book")}
                      </Button>
                    )}
                  />
                ) : (
                  <>
                    {servicesQuery.isLoading ? (
                      <div aria-busy="true" className="h-80 animate-pulse rounded-3xl bg-muted" />
                    ) : (
                      <p className="text-muted-foreground">
                        {tc("this_shop_hasnt_published_its_service")}
                      </p>
                    )}
                  </>
                )}
              </ProfileSection>
            )}
            {team.length > 0 && (
              <ProfileSection id="team" title={tc("meet_the_team")}>
                <BusinessTeam staff={team} ratings={staffRatings} />
              </ProfileSection>
            )}
            {photos.length > 3 && (
              <ProfileSection id="photos" title={tc("photos")}>
                <PhotoGrid photos={photos} />
              </ProfileSection>
            )}
            {!notJoined && (
              <ProfileSection id="reviews" title={tc("reviews")}>
                <BusinessReviews
                  businessId={business.id}
                  isOwner={business.owner_id === user?.id}
                />
              </ProfileSection>
            )}
            <ProfileSection id="info" title={tc("practical_info")}>
              <BusinessInfo
                business={business as BusinessDetails}
                hours={branchHoursQuery.data}
                branchLat={activeBranch?.latitude}
                branchLng={activeBranch?.longitude}
              />
            </ProfileSection>
          </div>
        </div>
        {canBook && (
          <aside className="sticky top-24 mt-6 hidden rounded-4xl border bg-card p-6 lg:block">
            <p className="text-h3">{business.name}</p>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
              {!notJoined && (
                <RatingLine rating={Number(business.rating)} count={business.review_count} />
              )}
              <OpenNow hours={branchHoursQuery.data} timezone={business.timezone} />
            </p>
            {fromPrice != null && (
              <p className="mt-4 text-lg font-semibold">
                {tc("from", { v1: formatMoney(fromPrice, business.currency, lang) })}
              </p>
            )}
            <Button variant="lime" size="lg" className="mt-3 w-full" onClick={startBooking}>
              {tc("book_now")}
            </Button>
          </aside>
        )}
      </div>
      <MadeWithDallty />
    </div>
  );
}
