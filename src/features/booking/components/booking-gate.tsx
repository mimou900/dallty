import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/features/auth/use-auth";
import { useTranslation } from "@/lib/i18n/hooks";
import { FinishProfile, QuickSignIn } from "@/features/auth/components/quick-sign-in";
import type { BookingFlow } from "@/features/booking/use-booking-flow";

export function BookingGate({ flow }: { flow: BookingFlow }) {
  const { user } = useAuth();
  const { t: ta } = useTranslation("auth");
  const queryClient = useQueryClient();
  const { gate, signInReturnTo, stashBooking, profileQuery, needsPhone } = flow;

  return (
    <section className="mx-auto mt-8 max-w-md animate-fade-up">
      {gate === "loading" && <div className="h-64 animate-pulse rounded-3xl bg-muted" />}
      {gate === "signin" && (
        <QuickSignIn
          title={ta("book_title")}
          oauthReturnTo={signInReturnTo}
          beforeOAuth={stashBooking}
        />
      )}
      {gate === "profile" && user && (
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
