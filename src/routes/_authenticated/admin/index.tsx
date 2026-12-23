import { useMemo } from "react";
import { createFileRoute } from "@tanstack/react-router";

import { DayBoard } from "@/features/desk/components/day-board";
import { ListingReadiness } from "@/features/desk/components/listing-readiness";
import { useManagedBusinesses } from "@/features/desk/queries/businesses";
import { useManagedStaff, useStaffSchedules } from "@/features/desk/queries/staff";
import { useManagedServices, useStaffServices } from "@/features/desk/queries/services";

export const Route = createFileRoute("/_authenticated/admin/")({
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: TodayPage,
});

/** The first thing a salon sees: today's clients. Set-up steps only while some are left. */
function TodayPage() {
  const businesses = useManagedBusinesses();
  const ids = useMemo(() => (businesses.data ?? []).map((b) => b.id), [businesses.data]);
  const team = useManagedStaff(ids);
  const services = useManagedServices(ids);
  const links = useStaffServices(ids);
  const people = useMemo(
    () => (team.data ?? []).filter((s) => s.is_active).map((s) => s.id),
    [team.data],
  );
  const shifts = useStaffSchedules(people);

  const offered = new Set((services.data ?? []).filter((s) => s.is_active).map((s) => s.id));
  // A count that is still loading must not flash as a missing step.
  const ready =
    team.isSuccess &&
    services.isSuccess &&
    (!team.data.length || links.isSuccess) &&
    (!people.length || shifts.isSuccess);

  return (
    <DayBoard>
      {ready && (
        <ListingReadiness
          activeServices={offered.size}
          activeStaff={people.length}
          linkedPairs={
            (links.data ?? []).filter(
              (l) => people.includes(l.staff_id) && offered.has(l.service_id),
            ).length
          }
          staffWithHours={new Set((shifts.data ?? []).map((s) => s.staff_id)).size}
        />
      )}
    </DayBoard>
  );
}
