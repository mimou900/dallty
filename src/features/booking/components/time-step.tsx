import { Link } from "@tanstack/react-router";
import { BellRing, Loader } from "@/components/icons";
import { formatInTimezone } from "@/lib/countries";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import { useTranslation } from "@/lib/i18n/hooks";
import { useLocale } from "@/lib/i18n";
import { useDateFormat } from "@/hooks/use-date-format";
import { bookingErrorMessage } from "@/features/booking/booking-errors";
import type { BookingFlow } from "@/features/booking/use-booking-flow";

export function TimeStep({ flow }: { flow: BookingFlow }) {
  const { user } = useAuth();
  const { t: tc } = useTranslation("client");
  const formatDate = useDateFormat();
  const { t: tb } = useTranslation("booking");
  const { lang } = useLocale();
  const {
    day,
    staffMember,
    slots,
    slotsLoading,
    notJoined,
    waitlistEntry,
    autoBook,
    setAutoBook,
    requireConfirmation,
    setRequireConfirmation,
    joinWaitlist,
    stashBooking,
    businessSlug,
    bookingPhase,
    setBookingErrorCode,
    setBookingPhase,
    slot,
    createHold,
    resetHold,
    setSlot,
    staffId,
    setStep,
    businessTz,
  } = flow;

  return (
    <section className="mt-7 animate-fade-up">
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
        <h2 className="text-h2">{tc("pick_a_time")}</h2>
      </div>
      <p className="mt-1 text-sm text-muted-foreground">
        {tc("with_4", {
          v1: formatDate(new Date(day), "EEEE d MMMM"),
          v2: staffMember?.full_name ?? tc("any_professional_inline"),
        })}
      </p>

      {slotsLoading ? (
        <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-12 animate-pulse rounded-2xl bg-muted" />
          ))}
        </div>
      ) : !slots.some((s) => s.available) ? (
        <div className="mt-6 space-y-4 rounded-3xl glass p-6">
          <p className="text-sm text-muted-foreground">{tc("no_times_left_on_this_day")}</p>
          {waitlistEntry ? (
            <p className="flex items-center gap-2 text-sm font-bold text-foreground">
              <BellRing className="size-4" />
              {tc("youre_on_the_waitlist_for_this")}
            </p>
          ) : user ? (
            <>
              <label className="flex cursor-pointer items-center gap-3 rounded-2xl glass-soft px-4 py-3">
                <span className="min-w-0">
                  <span className="block text-sm font-bold">
                    {tc("book_it_for_me_automatically")}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {tc("the_first_freed_slot_on_this")}
                  </span>
                </span>
                <input
                  type="checkbox"
                  className="ms-auto size-5 accent-[hsl(var(--primary))]"
                  checked={autoBook}
                  onChange={(e) => setAutoBook(e.target.checked)}
                />
              </label>
              {autoBook && (
                <label className="flex cursor-pointer items-center gap-3 rounded-2xl glass-soft px-4 py-3">
                  <span className="min-w-0">
                    <span className="block text-sm font-bold">{tc("ask_me_to_confirm_first")}</span>
                    <span className="block text-xs text-muted-foreground">
                      {tc("we_hold_the_slot_as_pending")}
                    </span>
                  </span>
                  <input
                    type="checkbox"
                    className="ms-auto size-5 accent-[hsl(var(--primary))]"
                    checked={requireConfirmation}
                    onChange={(e) => setRequireConfirmation(e.target.checked)}
                  />
                </label>
              )}
              <button
                type="button"
                disabled={joinWaitlist.isPending}
                onClick={() => joinWaitlist.mutate()}
                className="press flex min-h-12 items-center gap-2 rounded-2xl bg-primary px-5 text-sm font-bold text-primary-foreground disabled:opacity-60"
              >
                {joinWaitlist.isPending ? (
                  <Loader className="size-4 animate-spin" />
                ) : (
                  <BellRing className="size-4" />
                )}
                {tc("join_the_waitlist")}
              </button>
            </>
          ) : (
            <Link
              to="/auth"
              onClick={stashBooking}
              search={{ next: `/business/${businessSlug}` }}
              className="press inline-flex min-h-12 items-center rounded-2xl bg-primary px-5 text-sm font-bold text-primary-foreground"
            >
              {tc("sign_in_to_join_the_waitlist")}
            </Link>
          )}
        </div>
      ) : (
        <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-4">
          {bookingPhase === "slot_unavailable" && (
            <p className="col-span-full rounded-2xl bg-destructive/10 px-4 py-2.5 text-sm font-semibold text-destructive">
              {bookingErrorMessage("SLOT_UNAVAILABLE", tb)}
            </p>
          )}
          {bookingPhase === "account_blocked" && (
            <div className="col-span-full space-y-3 rounded-2xl bg-destructive/10 px-4 py-3.5 text-center">
              <p className="text-sm font-semibold text-destructive">
                {bookingErrorMessage("CUSTOMER_ACCOUNT_REQUIRED", tb)}
              </p>
              <button
                type="button"
                onClick={async () => {
                  await supabase.auth.signOut();
                  setBookingErrorCode(null);
                  setBookingPhase("idle");
                }}
                className="press min-h-11 rounded-2xl bg-primary px-5 text-sm font-bold text-primary-foreground"
              >
                {tb("hold.sign_out_continue_as_customer")}
              </button>
            </div>
          )}
          {slots.map((s) => {
            const active = slot === s.slot;
            const pickingThis = active && createHold.isPending;
            return (
              <button
                key={s.slot}
                type="button"
                disabled={!s.available || createHold.isPending}
                onClick={() => {
                  resetHold();
                  setSlot(s.slot);
                  // Every booking needs a signed-in customer account -- if the
                  // visitor isn't authenticated yet, go straight to the inline
                  // sign-in step instead of creating a hold. The hold is created
                  // automatically the moment `user` lands (see the effect near
                  // createHold's declaration), through the same authenticated path
                  // a returning customer uses.
                  if (notJoined) {
                    setStep(5);
                  } else if (user) {
                    createHold.mutate({ staffId, startsAt: s.slot });
                  } else {
                    setStep(4);
                  }
                }}
                aria-pressed={active}
                aria-busy={pickingThis}
                className={`flex min-h-12 items-center justify-center gap-1.5 rounded-2xl text-sm font-bold transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground"
                    : s.available
                      ? "glass"
                      : "bg-muted text-muted-foreground line-through"
                } ${createHold.isPending && !pickingThis ? "opacity-50" : ""}`}
              >
                {pickingThis && <Loader className="size-3.5 animate-spin" />}
                {formatInTimezone(
                  s.slot,
                  businessTz,
                  { hour: "2-digit", minute: "2-digit", hour12: false },
                  lang,
                )}
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
