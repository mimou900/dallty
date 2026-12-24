import { Link } from "@tanstack/react-router";

import { PropImage } from "@/components/shared/prop-image";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import type { BookingFlow } from "@/features/booking/use-booking-flow";
import { DEFAULT_SEARCH } from "@/features/search/search-params";
import { useTranslation } from "@/lib/i18n/hooks";

/** Said after "Confirm", for a salon that has not joined Dallty: nothing was booked. */
export function NotAccepting({ flow }: { flow: BookingFlow }) {
  const { t: tc } = useTranslation("client");
  const { refused, setRefused, business } = flow;
  return (
    <ResponsiveSheet
      open={refused}
      onOpenChange={setRefused}
      title={tc("not_accepting_title")}
      footer={
        <Button asChild variant="lime" size="lg" className="w-full">
          <Link to="/search" search={DEFAULT_SEARCH}>
            {tc("see_other_salons")}
          </Link>
        </Button>
      }
    >
      <div className="flex flex-col items-center pb-2 text-center">
        <PropImage name="calendar" className="size-36" />
        <p className="mt-3 text-pretty text-lg">
          {tc("not_accepting_sub", { v1: business?.name ?? "" })}
        </p>
      </div>
    </ResponsiveSheet>
  );
}
