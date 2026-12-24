import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { X } from "@/components/icons";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { catchUpPayments } from "@/features/payments/api/online-payment.functions";
import { useAuth } from "@/features/auth/use-auth";
import { landingForRoles } from "@/features/auth/post-login";
import { claimGuestBookingsForCurrentUser } from "@/features/account/api/account.functions";
import { ClientShell } from "@/components/shared/client-shell";
import { LoggedOutCard } from "@/features/auth/components/logged-out-card";
import { salonClock } from "@/lib/countries";
import { sendSoon } from "@/features/notifications/send-soon";
import { useTranslation } from "@/lib/i18n/hooks";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/empty-state";
import { useDateFormat } from "@/hooks/use-date-format";
import {
  STATUS_FILTERS,
  type StatusFilter,
  type BookingRow,
  isTerminalNegative,
} from "@/features/booking/my-booking";
import { StatusTabs } from "@/features/booking/components/booking-status-tabs";
import { NextAppointmentCard } from "@/features/booking/components/next-appointment-card";
import { reportCancelled } from "@/features/booking/api/booking-engine.functions";
import { BookingDetailDrawer } from "@/features/booking/components/booking-detail-drawer";
import { Section } from "@/features/booking/components/booking-section";

export const Route = createFileRoute("/bookings")({
  // The person's own bookings as a client, for everyone: owners and professionals manage their
  // salon's on the salon side. No `beforeLoad` gate here (this route is intentionally NOT nested
  // under `_authenticated`, see `LoggedOutCard`'s doc comment for why).
  // `?open=<bookingId>` auto-opens that booking's detail drawer — the target every
  // notification's deep_link points at (see notify_booking_audience() /
  // notify_waitlist_on_free_slot()), since there's no separate /bookings/:id route.
  // `?status=` persists the active status tab across refresh/back-forward — purely
  // a URL-state convenience, filtering itself stays client-side (see body below).
  // `status` stays optional in this return type (even though the body always
  // resolves a concrete value) so every existing `<Link to="/bookings">` /
  // `navigate({ to: "/bookings" })` elsewhere in the app — none of which pass a
  // `search` object at all — keeps type-checking; the component defaults it
  // to "all" itself (see `activeStatus`).
  validateSearch: (search: Record<string, unknown>): { open?: string; status?: StatusFilter } => ({
    open: typeof search.open === "string" ? search.open : undefined,
    status: STATUS_FILTERS.includes(search.status as StatusFilter)
      ? (search.status as StatusFilter)
      : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Your bookings — Dallty" },
      {
        name: "description",
        content:
          "Track upcoming salon appointments, manage your calendar and cancel or confirm in one tap.",
      },
      { property: "og:title", content: "Your bookings — Dallty" },
      { property: "og:description", content: "Your Dallty appointment calendar in one place." },
    ],
  }),
  component: BookingsPage,
});

type WaitlistRow = {
  id: string;
  day: string;
  status: string;
  business_id: string;
  businesses: { name: string; slug: string } | null;
  services: { name: string } | null;
  staff: { full_name: string } | null;
};

function BookingsPage() {
  const { t: tc } = useTranslation("client");
  const formatDate = useDateFormat();
  const { user, roles, loading: authLoading } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { open: openParam, status } = Route.useSearch();
  const statusFilter: StatusFilter = status ?? "all";
  const { t } = useTranslation("booking");
  const [pendingCancel, setPendingCancel] = useState<BookingRow | null>(null);
  const cancelling = Boolean(pendingCancel);
  const [detailId, setDetailId] = useState<string | null>(null);

  function closeDetail() {
    setDetailId(null);
    if (openParam)
      navigate({
        to: "/bookings",
        search: (prev) => ({ ...prev, open: undefined }),
        replace: true,
      });
  }

  function setStatusFilter(next: StatusFilter) {
    navigate({
      to: "/bookings",
      search: (prev) => ({ ...prev, status: next === "all" ? undefined : next }),
      replace: true,
    });
  }

  // One-time, idempotent: attach any guest bookings placed under this
  // account's email before it existed. Safe no-op when there's nothing to
  // claim; runs regardless of which sign-in method was used.
  const claimedOnce = useRef(false);
  useEffect(() => {
    if (!user || claimedOnce.current) return;
    claimedOnce.current = true;
    claimGuestBookingsForCurrentUser()
      .then(({ claimed }) => {
        if (claimed > 0) {
          queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
          toast.success(
            claimed === 1
              ? tc("linked_a_previous_booking_to_your")
              : tc("linked_previous_bookings_to_your_account", { v1: claimed }),
          );
        }
      })
      .catch(() => {});
  }, [user, queryClient]);

  // A payment page closed before coming back here may well have been paid.
  useEffect(() => {
    if (!user) return;
    catchUpPayments()
      .then(({ paid }) => {
        if (paid) void queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      })
      .catch(() => {});
  }, [user, queryClient]);

  const bookingsQuery = useQuery({
    queryKey: ["my-bookings", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bookings")
        .select(
          "id, business_id, starts_at, ends_at, status, total_price, reference, discount_amount, original_price, payment_status, businesses(name, slug, area, currency, timezone, address, city, maps_url, phone, image_url, is_verified), services(id, name, duration_minutes, category), staff(id, full_name)",
        )
        // `held`/`expired` are checkout-hold mechanics, never a real booking
        // the customer should see — excluded here, not just hidden in the UI.
        .not("status", "in", "(held,expired)")
        // An owner may read their salon's bookings too: those are on the salon side.
        .eq("customer_id", user!.id)
        .order("starts_at", { ascending: true });
      if (error) throw error;
      return data as unknown as BookingRow[];
    },
  });

  const waitlistQuery = useQuery({
    queryKey: ["my-waitlist", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("waitlist_entries")
        .select(
          "id, day, status, business_id, businesses(name, slug), services(name), staff(full_name)",
        )
        .eq("customer_id", user!.id)
        .in("status", ["waiting", "notified"])
        .order("day");
      if (error) throw error;
      return data as unknown as WaitlistRow[];
    },
  });

  useEffect(() => {
    const channel = supabase
      .channel("my-bookings")
      .on("postgres_changes", { event: "*", schema: "public", table: "bookings" }, () => {
        queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      })
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "waitlist_entries" },
        (payload) => {
          queryClient.invalidateQueries({ queryKey: ["my-waitlist"] });
          const next = payload.new as { status?: string } | null;
          if (next?.status === "notified") {
            toast.success(tc("a_slot_just_opened_up_a"));
          }
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  async function updateStatus(id: string, status: "confirmed" | "cancelled") {
    const { error } = await supabase.from("bookings").update({ status }).eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(
      status === "cancelled" ? tc("booking_cancelled") : tc("marked_as", { v1: status }),
    );
    if (status === "cancelled") void reportCancelled({ data: { bookingId: id } }).catch(() => {});
    sendSoon();
    queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
  }

  async function leaveWaitlist(id: string) {
    const { error } = await supabase.from("waitlist_entries").delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    queryClient.invalidateQueries({ queryKey: ["my-waitlist"] });
  }

  // Deep link from a notification ("?open=<id>") auto-opens that booking's drawer once
  // the list has loaded far enough to actually contain it.
  useEffect(() => {
    if (openParam) setDetailId(openParam);
  }, [openParam]);

  // Notifications to a salon link here too: a booking that is not this person's own is on
  // the salon side.
  const salonHome = landingForRoles(roles);
  const notMine =
    Boolean(openParam) &&
    bookingsQuery.isSuccess &&
    !bookingsQuery.data.some((b) => b.id === openParam);
  useEffect(() => {
    if (notMine && salonHome !== "/bookings") void navigate({ to: salonHome, replace: true });
  }, [notMine, salonHome, navigate]);

  const bookings = bookingsQuery.data ?? [];
  const detailBooking = bookings.find((b) => b.id === detailId) ?? null;

  // The single next appointment, and everything else upcoming — derived once,
  // off the same array, so a booking can never appear in both (brief §8/§33):
  // `upcomingRest` is `active` minus its own first element, never a second
  // independent filter that could disagree with `nextUp`.
  const active = useMemo(
    () =>
      bookings
        .filter(
          (b) =>
            (b.status === "confirmed" || b.status === "pending") &&
            new Date(b.starts_at).getTime() >= Date.now(),
        )
        .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()),
    [bookings],
  );
  const nextUp = active[0] ?? null;
  const upcomingRest = active.slice(1);

  // A specific status tab filters the REAL status column (brief §33), not a
  // time-based inference — Confirmed/Pending/Completed can include past rows,
  // exactly as the underlying data says.
  const filteredBookings = useMemo(() => {
    if (statusFilter === "all") return [];
    if (statusFilter === "cancelled") {
      return bookings.filter((b) => isTerminalNegative(b.status));
    }
    return bookings.filter((b) => b.status === statusFilter);
  }, [bookings, statusFilter]);

  const hasAnyBookings = bookings.length > 0;

  // This route is deliberately NOT nested under `_authenticated` (see the
  // top of this file) so a signed-out visitor lands on the real page
  // instead of being bounced straight to `/auth` — they see what the page
  // is for and can choose to sign in. `authLoading` guards against a false
  // "logged out" flash for a visitor who *is* signed in, while the
  // session is still resolving on first load.
  if (authLoading) {
    return (
      <ClientShell
        title={t("customer.page_title")}
        subtitle={t("customer.page_subtitle")}
        surface="cream"
      >
        <div className="mt-6 space-y-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-28 animate-pulse rounded-3xl bg-muted" />
          ))}
        </div>
      </ClientShell>
    );
  }
  if (!user) {
    return (
      <ClientShell
        title={t("customer.page_title")}
        subtitle={t("customer.page_subtitle")}
        surface="cream"
      >
        <LoggedOutCard
          prop="no-bookings"
          title={t("customer.logged_out_title")}
          subtitle={t("customer.logged_out_subtitle")}
          nextPath="/bookings"
        />
      </ClientShell>
    );
  }

  return (
    <ClientShell
      title={t("customer.page_title")}
      subtitle={t("customer.page_subtitle")}
      surface="cream"
    >
      <div>
        <StatusTabs active={statusFilter} onChange={setStatusFilter} />

        {bookingsQuery.isLoading ? (
          <div className="mt-6 space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-28 animate-pulse rounded-3xl bg-muted" />
            ))}
          </div>
        ) : !hasAnyBookings ? (
          <EmptyState
            prop="no-bookings"
            title={t("customer.no_bookings_title")}
            action={
              <Button asChild variant="lime" size="lg">
                <Link to="/">{t("customer.discover_cta")}</Link>
              </Button>
            }
          />
        ) : statusFilter === "all" ? (
          nextUp ? (
            <>
              <NextAppointmentCard
                booking={nextUp}
                onRequestCancel={setPendingCancel}
                onOpenDetail={setDetailId}
              />
              {upcomingRest.length > 0 && (
                <Section
                  title={t("customer.upcoming")}
                  items={upcomingRest}
                  onOpenDetail={setDetailId}
                />
              )}
            </>
          ) : (
            <EmptyState prop="no-bookings" title={t("customer.empty_all")} />
          )
        ) : filteredBookings.length > 0 ? (
          <Section title={null} items={filteredBookings} onOpenDetail={setDetailId} />
        ) : (
          <EmptyState
            prop="calendar"
            title={t(
              statusFilter === "confirmed"
                ? "customer.empty_confirmed"
                : statusFilter === "pending"
                  ? "customer.empty_pending"
                  : statusFilter === "cancelled"
                    ? "customer.empty_cancelled"
                    : "customer.empty_completed",
            )}
          />
        )}

        {(waitlistQuery.data?.length ?? 0) > 0 && (
          <section className="mt-10">
            <h2 className="text-h3 mb-3">{tc("waitlist")}</h2>
            <div className="space-y-3">
              {waitlistQuery.data?.map((w) => (
                <article key={w.id} className="rounded-3xl glass p-5">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-extrabold">{w.services?.name}</h3>
                      <p className="truncate text-sm text-muted-foreground">
                        {w.businesses?.name} · {w.staff?.full_name} ·{" "}
                        {formatDate(new Date(w.day), "EEE d MMM")}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-3 py-1 text-xs font-bold ${
                        w.status === "notified"
                          ? "bg-primary text-primary-foreground"
                          : "bg-secondary"
                      }`}
                    >
                      {w.status === "notified" ? tc("slot_open") : tc("waiting")}
                    </span>
                  </div>
                  <div className="mt-4 flex items-center gap-2">
                    <Link
                      to="/business/$businessSlug"
                      params={{ businessSlug: w.businesses?.slug ?? "" }}
                      className="press flex min-h-11 items-center rounded-2xl bg-primary px-4 text-sm font-bold text-primary-foreground"
                    >
                      {w.status === "notified" ? tc("book_the_free_slot") : tc("view_availability")}
                    </Link>
                    <button
                      type="button"
                      onClick={() => leaveWaitlist(w.id)}
                      className="flex min-h-11 items-center gap-1.5 rounded-2xl glass-soft px-4 text-sm font-semibold"
                    >
                      <X className="size-4" />
                      {tc("leave")}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </section>
        )}

        <AlertDialog open={cancelling} onOpenChange={(open) => !open && setPendingCancel(null)}>
          <AlertDialogContent className="rounded-3xl border-0 bg-background p-0 sm:rounded-3xl">
            <div className="p-6">
              <AlertDialogHeader className="text-start">
                <AlertDialogTitle className="text-xl font-extrabold">
                  {t("customer.cancel_title")}
                </AlertDialogTitle>
                <AlertDialogDescription className="text-sm leading-relaxed">
                  {t("cancel_confirm_body")}
                </AlertDialogDescription>
              </AlertDialogHeader>
              {pendingCancel && (
                <div className="mt-4 rounded-2xl bg-muted p-4 text-sm">
                  <p className="font-extrabold">{pendingCancel.services?.name}</p>
                  <p className="mt-0.5 text-muted-foreground">
                    {pendingCancel.businesses?.name} · {pendingCancel.staff?.full_name}
                  </p>
                  <p className="mt-2 font-semibold">
                    {formatDate(
                      salonClock(pendingCancel.starts_at, pendingCancel.businesses?.timezone),
                      "EEE d MMM · HH:mm",
                    )}
                  </p>
                </div>
              )}
            </div>
            <AlertDialogFooter className="flex-col-reverse gap-2 border-t p-4 sm:flex-col-reverse">
              <AlertDialogCancel
                onClick={() => setPendingCancel(null)}
                className="min-h-12 w-full rounded-2xl border-0 bg-muted font-bold text-foreground hover:bg-muted/80"
              >
                {t("customer.keep")}
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={async () => {
                  if (!pendingCancel) return;
                  const id = pendingCancel.id;
                  setPendingCancel(null);
                  await updateStatus(id, "cancelled");
                }}
                className="min-h-12 w-full rounded-2xl bg-destructive font-bold text-destructive-foreground hover:bg-destructive/90"
              >
                {t("customer.confirm")}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        <BookingDetailDrawer
          booking={detailBooking}
          open={Boolean(detailId)}
          onClose={closeDetail}
          onRequestCancel={setPendingCancel}
        />
      </div>
    </ClientShell>
  );
}
