import { useTranslation } from "@/lib/i18n/hooks";
import { DemandNote } from "@/features/booking/components/demand-note";
import { AvailabilityCalendar } from "@/features/booking/components/availability-calendar";
import type { BookingFlow } from "@/features/booking/use-booking-flow";

export function DateStep({ flow }: { flow: BookingFlow }) {
  const { t: tc } = useTranslation("client");
  const {
    staffMember,
    dayWindowOffset,
    setDayWindowOffset,
    dayStatuses,
    dayAvailabilityQuery,
    staffId,
    serviceId,
    day,
    resetHold,
    setDay,
    setSlot,
    setStep,
    business,
    notJoined,
  } = flow;

  return (
    <section className="mt-7 animate-fade-up">
      <h2 className="text-h2">{tc("pick_a_date")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {staffMember ? tc("with_3", { v1: staffMember.full_name }) : tc("with_any_professional")}
      </p>
      {business && !notJoined && dayWindowOffset === 0 && (
        <DemandNote
          days={dayStatuses}
          rating={Number(business.rating)}
          reviews={business.review_count}
          timezone={business.timezone}
        />
      )}
      <div className="mt-4">
        <AvailabilityCalendar
          days={30}
          windowOffset={dayWindowOffset}
          onPrevWindow={() => setDayWindowOffset((o) => Math.max(0, o - 30))}
          onNextWindow={() => setDayWindowOffset((o) => o + 30)}
          data={dayStatuses}
          loading={dayAvailabilityQuery.isLoading}
          ready={Boolean(staffId && serviceId)}
          value={day}
          onSelect={(value) => {
            resetHold();
            setDay(value);
            setSlot(null);
            setStep(3);
          }}
        />
      </div>
    </section>
  );
}
