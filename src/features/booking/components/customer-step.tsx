import { useQueryClient } from "@tanstack/react-query";

import { ArrowLeft } from "@/components/icons";
import { FinishProfile, QuickSignIn } from "@/features/auth/components/quick-sign-in";
import { useAuth } from "@/features/auth/use-auth";
import { HoldCountdown } from "@/features/booking/components/hold-countdown";
import { HoldExpired } from "@/features/booking/components/hold-expired";
import type { BookingFlow } from "@/features/booking/use-booking-flow";
import { useTranslation } from "@/lib/i18n/hooks";

/**
 * After the time: sign in, or make an account right here (it is the same form), then the full
 * name and phone number if the account does not have them. A client we know never sees this:
 * the step passes by itself (see useBookingHold).
 */
export function CustomerStep({ flow }: { flow: BookingFlow }) {
  const { user } = useAuth();
  const { t: ta } = useTranslation("auth");
  const { t: tb } = useTranslation("booking");
  const { t: tc } = useTranslation("client");
  const queryClient = useQueryClient();
  const { identityLoading, identityComplete, profileQuery, needsPhone, back } = flow;
  const { bookingPhase, holdSecondsLeft } = flow;

  return (
    <section className="mx-auto mt-5 max-w-md animate-fade-up">
      <div className="mb-3 flex min-h-11 items-center justify-between gap-3">
        <button
          type="button"
          onClick={back}
          className="-ms-1 inline-flex min-h-11 items-center gap-2 font-semibold"
        >
          <ArrowLeft aria-hidden className="size-5 rtl:rotate-180" />
          {tc("back")}
        </button>
        <HoldCountdown phase={bookingPhase} secondsLeft={holdSecondsLeft} tb={tb} />
      </div>
      {bookingPhase === "hold_expired" ? (
        <HoldExpired flow={flow} />
      ) : identityLoading || identityComplete ? (
        <div aria-busy="true" className="h-64 animate-pulse rounded-3xl bg-muted" />
      ) : !user ? (
        <QuickSignIn title={ta("book_title")} />
      ) : profileQuery.isError ? (
        <button
          type="button"
          onClick={() => void profileQuery.refetch()}
          className="press min-h-12 w-full rounded-2xl bg-secondary font-semibold"
        >
          {tb("hold.try_again")}
        </button>
      ) : (
        <FinishProfile
          userId={user.id}
          name={profileQuery.data?.full_name || (user.user_metadata?.full_name as string) || ""}
          needsPhone={needsPhone}
          onDone={() =>
            void queryClient.invalidateQueries({ queryKey: ["booking-profile", user.id] })
          }
        />
      )}
    </section>
  );
}
