import { useEffect, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { ArrowLeft, Check, Loader } from "@/components/icons";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { moveMyBooking } from "@/features/booking/api/booking-ops.functions";
import { bookingErrorMessage, extractBookingErrorCode } from "@/features/booking/booking-errors";
import {
  AvailabilityCalendar,
  type DayAvailability,
} from "@/features/booking/components/availability-calendar";
import { RulesNote, useBookingRules } from "@/features/booking/components/rules-note";
import {
  getAvailableSlots,
  getStaffDayAvailability,
} from "@/features/business/api/business-detail.functions";
import { useDateFormat } from "@/hooks/use-date-format";
import { supabase } from "@/integrations/supabase/client";
import { formatInTimezone, salonClock } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/reschedule/$bookingId")({
  head: () => ({ meta: [{ title: "Dallty" }, { name: "robots", content: "noindex" }] }),
  component: ReschedulePage,
});

const DAYS = 30;

/** Moves an appointment the way it was booked: the day, then the hour, then a last look. */
function ReschedulePage() {
  const { t: tc } = useTranslation("client");
  const { t: tb } = useTranslation("booking");
  const { lang } = useLocale();
  const formatDate = useDateFormat();
  const { bookingId } = Route.useParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [step, setStep] = useState<"day" | "hour" | "check">("day");
  const [offset, setOffset] = useState(0);
  const [day, setDay] = useState("");
  const [slot, setSlot] = useState<string | null>(null);

  const bookingQuery = useQuery({
    queryKey: ["booking", bookingId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bookings")
        .select(
          "id, business_id, branch_id, service_id, staff_id, starts_at, status, services(name), staff(full_name), businesses(name, timezone)",
        )
        .eq("id", bookingId)
        .single();
      if (error) throw error;
      return data;
    },
  });
  const booking = bookingQuery.data;
  const rules = useBookingRules(bookingId);
  const over = rules.data?.over;
  const blocked = over && over.reason !== "absent";
  const zone = booking?.businesses?.timezone;

  const whose = {
    staffId: [booking?.staff_id ?? ""],
    branchId: booking?.branch_id ?? "",
    serviceId: booking?.service_id ?? "",
  };
  const days = useQuery({
    queryKey: ["day-availability", "move", bookingId, offset],
    enabled: Boolean(booking),
    queryFn: async () =>
      (await getStaffDayAvailability({
        data: { ...whose, days: offset + DAYS },
      })) as DayAvailability[],
  });
  const slots = useQuery({
    queryKey: ["slots", "move", bookingId, day],
    enabled: Boolean(booking && day),
    queryFn: () => getAvailableSlots({ data: { ...whose, day } }),
  });

  const businessId = booking?.business_id;
  useEffect(() => {
    if (!businessId) return;
    const channel = supabase
      .channel(`reschedule-${businessId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "bookings",
          filter: `business_id=eq.${businessId}`,
        },
        () => {
          void queryClient.invalidateQueries({ queryKey: ["slots"] });
          void queryClient.invalidateQueries({ queryKey: ["day-availability"] });
        },
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [businessId, queryClient]);

  const move = useMutation({
    mutationFn: () =>
      moveMyBooking({
        data: { bookingId, day, startsAt: new Date(slot!).toISOString() },
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["slots"] });
      void queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      toast.success(tc("appointment_moved"));
      void navigate({ to: "/bookings", search: { open: bookingId } });
    },
    onError: (error) => {
      const code = extractBookingErrorCode(error);
      toast.error(bookingErrorMessage(code, tb));
      void queryClient.invalidateQueries({ queryKey: ["slots"] });
      if (code === "SLOT_UNAVAILABLE") {
        setSlot(null);
        setStep("hour");
      }
    },
  });

  function back() {
    if (step === "check") setStep("hour");
    else if (step === "hour") setStep("day");
    else void navigate({ to: "/bookings", search: { open: bookingId } });
  }

  const say = (iso: string) => formatDate(salonClock(iso, zone), "EEEE d MMMM · HH:mm");
  const free = (slots.data ?? []).filter((one) => one.available);

  return (
    <div className="flex min-h-dvh flex-col bg-background">
      <header className="sticky top-0 z-10 border-b bg-background pt-[env(safe-area-inset-top)]">
        <div className="mx-auto flex min-h-16 max-w-2xl items-center gap-3 px-4">
          <button
            type="button"
            onClick={back}
            className="press flex min-h-12 shrink-0 items-center gap-1.5 rounded-full bg-secondary pe-4 ps-3 font-semibold"
          >
            <ArrowLeft aria-hidden className="size-5 rtl:rotate-180" weight="bold" />
            {tc("back")}
          </button>
          <h1 className="min-w-0 flex-1 truncate text-h3">{tc("reschedule")}</h1>
        </div>
        <div aria-hidden className="mx-auto grid max-w-2xl grid-cols-3 gap-1.5 px-4 pb-2">
          {(["day", "hour", "check"] as const).map((one, i, all) => (
            <span
              key={one}
              className={cn(
                "h-1.5 rounded-full",
                i <= all.indexOf(step) ? "bg-primary" : "bg-secondary",
              )}
            />
          ))}
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 px-4 pb-8 pt-6">
        {bookingQuery.isError ? (
          <EmptyState prop="error" title={tb("hold.error_booking_not_found")} />
        ) : !booking ? (
          <Loader aria-hidden className="mx-auto mt-16 size-8 animate-spin" />
        ) : blocked ? (
          <EmptyState prop="calendar" title={tb("hold.error_moves")} />
        ) : step === "day" ? (
          <>
            <div className="rounded-3xl bg-secondary p-5">
              <p className="text-muted-foreground">{tc("move_now_at")}</p>
              <p className="text-h3 first-letter:uppercase">{say(booking.starts_at)}</p>
              <p className="mt-1">
                {[booking.services?.name, booking.businesses?.name].filter(Boolean).join(" · ")}
              </p>
            </div>
            <RulesNote bookingId={bookingId} />
            <h2 className="mb-4 mt-7 text-h2">{tc("move_when")}</h2>
            <AvailabilityCalendar
              days={DAYS}
              windowOffset={offset}
              onPrevWindow={() => setOffset((now) => Math.max(0, now - DAYS))}
              onNextWindow={() => setOffset((now) => now + DAYS)}
              data={days.data ?? []}
              loading={days.isLoading}
              ready
              value={day}
              onSelect={(value) => {
                setDay(value);
                setSlot(null);
              }}
            />
          </>
        ) : step === "hour" ? (
          <>
            <h2 className="text-h2">{tc("move_hour")}</h2>
            <p className="mt-1 text-lg first-letter:uppercase">
              {formatDate(new Date(`${day}T00:00:00`), "EEEE d MMMM")}
            </p>
            {slots.isLoading ? (
              <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-4">
                {Array.from({ length: 8 }, (_, i) => (
                  <div key={i} className="h-14 animate-pulse rounded-2xl bg-muted" />
                ))}
              </div>
            ) : free.length ? (
              <div className="mt-5 grid grid-cols-3 gap-3 sm:grid-cols-4">
                {free.map((one) => (
                  <button
                    key={one.slot}
                    type="button"
                    aria-pressed={slot === one.slot}
                    onClick={() => {
                      setSlot(one.slot);
                      setStep("check");
                    }}
                    className={cn(
                      "press min-h-14 rounded-2xl border text-lg font-semibold tabular-nums",
                      slot === one.slot
                        ? "border-primary bg-primary text-primary-foreground"
                        : "bg-card",
                    )}
                  >
                    {formatInTimezone(
                      one.slot,
                      zone,
                      { hour: "2-digit", minute: "2-digit", hour12: false },
                      lang,
                    )}
                  </button>
                ))}
              </div>
            ) : (
              <p className="mt-6 rounded-3xl bg-secondary p-6 text-lg">
                {tc("no_free_times_on_this_day")}
              </p>
            )}
          </>
        ) : (
          <>
            <h2 className="text-h2">{tc("move_check")}</h2>
            <dl className="mt-5 overflow-hidden rounded-3xl border bg-card">
              <div className="p-5 text-muted-foreground">
                <dt>{tc("move_before")}</dt>
                <dd className="text-lg line-through first-letter:uppercase">
                  {say(booking.starts_at)}
                </dd>
              </div>
              <div className="bg-primary-surface p-5">
                <dt>{tc("move_after")}</dt>
                <dd className="text-h3 first-letter:uppercase">{slot && say(slot)}</dd>
              </div>
            </dl>
            <p className="mt-4 text-lg">
              {[booking.services?.name, booking.staff?.full_name, booking.businesses?.name]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </>
        )}
      </main>

      {booking && !blocked && (
        <div className="sticky bottom-0 border-t bg-background px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-3">
          <div className="mx-auto max-w-2xl">
            {step === "check" ? (
              <Button
                variant="lime"
                size="lg"
                className="w-full"
                disabled={move.isPending || move.isSuccess}
                onClick={() => move.mutate()}
              >
                {move.isPending ? <Loader className="animate-spin" /> : <Check />}
                {tc("confirm_new_time")}
              </Button>
            ) : (
              <Button
                variant="lime"
                size="lg"
                className="w-full"
                disabled={step === "day" ? !day : !slot}
                onClick={() => setStep(step === "day" ? "hour" : "check")}
              >
                {tc("continue")}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
