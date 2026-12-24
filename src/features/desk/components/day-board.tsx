import { ClientTags } from "@/features/desk/components/client-tags";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { addDays, endOfDay, isSameDay, startOfDay } from "date-fns";
import { Check, Phone, Plus } from "@/components/icons";

import { useAddBooking } from "@/features/desk/components/add-booking";
import { BookingSheet, useBookingChanges } from "@/features/desk/components/booking-sheet";
import { useBookingItem } from "@/features/desk/use-booking-item";
import { DayStrip } from "@/features/desk/components/day-strip";
import { StatusPill } from "@/features/booking/components/booking-status";
import { PropImage } from "@/components/shared/prop-image";
import { Avatar } from "@/components/shared/tiles";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useManagedBusinesses } from "@/features/desk/queries/businesses";
import { useMyPlaces } from "@/features/desk/queries/staff";
import { useBookingContacts, useManagedBookings } from "@/features/desk/queries/bookings";
import { useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { telHref } from "@/lib/phone";
import { cn } from "@/lib/utils";

/** The working day, for owners and professionals alike: who comes, at what time,
 *  and one tap to say what happened. Professionals only ever get their own day. */
export function DayBoard({ children }: { children?: ReactNode }) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const queryClient = useQueryClient();
  const addBooking = useAddBooking();
  const { isStaffOnly } = useMyPlaces();

  const [day, setDay] = useState(() => startOfDay(new Date()));
  const [openId, setOpenId] = useState<string | null>(null);
  const [askCancel, setAskCancel] = useState(false);

  const businesses = useManagedBusinesses();
  const ids = useMemo(() => (businesses.data ?? []).map((b) => b.id), [businesses.data]);

  const range = useMemo(
    () => ({ from: startOfDay(day).toISOString(), to: endOfDay(day).toISOString() }),
    [day],
  );
  // From this morning, so a request nobody answered in time is still seen today.
  const ahead = useMemo(() => {
    const from = startOfDay(new Date());
    return { from: from.toISOString(), to: addDays(from, 180).toISOString() };
  }, []);

  const dayBookings = useManagedBookings(ids, range.from, range.to);
  const waiting = useManagedBookings(ids, ahead.from, ahead.to, "pending");
  const dayContacts = useBookingContacts(ids, range.from, range.to).data;
  const waitingContacts = useBookingContacts(
    waiting.data?.length ? ids : [],
    ahead.from,
    ahead.to,
  ).data;
  const toItem = useBookingItem(ids);
  const { busy, setStatus, noShow } = useBookingChanges(() => setOpenId(null));

  const requests = (waiting.data ?? []).map((b) => toItem(b, waitingContacts));
  const items = (dayBookings.data ?? [])
    .filter((b) => ["confirmed", "completed", "no_show"].includes(b.status))
    .map((b) => toItem(b, dayContacts));
  const open = [...items, ...requests].find((x) => x.id === openId) ?? null;

  // A booking made on a customer's phone shows up here by itself.
  const watched = ids.join(",");
  useEffect(() => {
    if (!watched) return;
    const channel = supabase
      .channel("day-board")
      .on("postgres_changes", { event: "*", schema: "public", table: "bookings" }, () => {
        void queryClient.invalidateQueries({ queryKey: ["admin-bookings"] });
      })
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [watched, queryClient]);

  const today = startOfDay(new Date());
  const title = isSameDay(day, today)
    ? t("today")
    : isSameDay(day, addDays(today, 1))
      ? t("tomorrow")
      : show.day(day);

  const near = isSameDay(day, today) || isSameDay(day, addDays(today, 1));

  return (
    <div className="mx-auto max-w-2xl space-y-5 xl:max-w-5xl">
      {children}

      <div className="flex items-end justify-between gap-2 overflow-hidden rounded-3xl bg-primary ps-5 text-primary-foreground">
        <div className="min-w-0 py-5">
          <h1 className="text-h1 first-letter:uppercase">{title}</h1>
          {near && <p className="mt-1 text-lg first-letter:uppercase">{show.day(day)}</p>}
          <p className="mt-3 w-fit rounded-full bg-lime px-3 py-1 font-semibold text-lime-foreground">
            {t("count", { v1: items.length })}
          </p>
        </div>
        <PropImage name="agenda" eager className="-me-1 size-36 self-center sm:size-40" />
      </div>
      <DayStrip day={day} onChange={setDay} />

      {requests.length > 0 && (
        <section className="rounded-3xl bg-wait/45 p-4">
          <h2 className="mb-3 text-h3">
            {t("new_requests")} · {requests.length}
          </h2>
          <ul className="grid grid-cols-1 gap-3 xl:grid-cols-2">
            {requests.map((x) => (
              <li key={x.id} className="rounded-2xl bg-card p-4">
                <button
                  type="button"
                  onClick={() => setOpenId(x.id)}
                  className="flex w-full items-center gap-3 text-start"
                >
                  <Avatar name={x.client} />
                  <span className="min-w-0">
                    <span className="block text-lg font-semibold">{x.client}</span>
                    <span className="block">
                      {[x.service, x.staff].filter(Boolean).join(" · ")}
                    </span>
                    <ClientTags tags={x.tags} paid={x.paid === "paid"} className="mt-1" />
                    <span className="block font-semibold">
                      {show.shortDay(x.startsAt)} · {show.time(x.startsAt)}
                    </span>
                  </span>
                </button>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button
                    variant="default"
                    size="lg"
                    disabled={busy}
                    onClick={() => setStatus(x.id, "confirmed")}
                  >
                    <Check /> {t("accept")}
                  </Button>
                  <Button
                    variant="outline"
                    size="lg"
                    disabled={busy}
                    onClick={() => {
                      setAskCancel(true);
                      setOpenId(x.id);
                    }}
                  >
                    {t("refuse")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section>
        {dayBookings.isError || businesses.isError ? (
          <div className="mt-6 text-center">
            <p className="text-lg">{t("load_error")}</p>
            <Button
              variant="outline"
              size="lg"
              className="mt-3"
              onClick={() => void queryClient.invalidateQueries({ queryKey: ["admin-bookings"] })}
            >
              {t("retry")}
            </Button>
          </div>
        ) : businesses.isLoading || dayBookings.isLoading ? (
          <div className="space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-3xl bg-muted" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="mt-6 flex flex-col items-center text-center">
            <PropImage name="free-day" className="size-44" />
            <p className="mt-2 text-h3">{t("empty")}</p>
            <Button variant="lime" size="lg" className="mt-4" onClick={() => addBooking()}>
              <Plus /> {t("add")}
            </Button>
          </div>
        ) : (
          <ul className="grid grid-cols-1 items-start gap-3 xl:grid-cols-2">
            {items.map((x) => {
              const active = x.status === "confirmed";
              const started = new Date(x.startsAt) <= new Date();
              const call = telHref(x.phone);
              return (
                <li
                  key={x.id}
                  className={cn(
                    "rounded-3xl p-4",
                    active ? "border border-s-4 border-s-primary bg-card" : "bg-muted",
                  )}
                >
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => setOpenId(x.id)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-start"
                    >
                      <span
                        className={cn(
                          "w-18 shrink-0 text-2xl font-semibold tabular-nums",
                          !active && "text-muted-foreground",
                        )}
                      >
                        {show.time(x.startsAt)}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-lg font-semibold">{x.client}</span>
                        <span className="block">
                          {[x.service, x.staff].filter(Boolean).join(" · ")}
                        </span>
                        <ClientTags tags={x.tags} paid={x.paid === "paid"} className="mt-1" />
                      </span>
                    </button>
                    {active && call && (
                      <a
                        href={call}
                        aria-label={`${t("call")} ${x.client}`}
                        className="press grid size-12 shrink-0 place-items-center rounded-full bg-secondary"
                      >
                        <Phone className="size-5" />
                      </a>
                    )}
                  </div>
                  {!active && (
                    <div className="mt-2">
                      <StatusPill status={x.status} forStaff />
                    </div>
                  )}
                  {active && started && (
                    <div className="mt-3 grid grid-flow-col auto-cols-fr gap-2">
                      <Button
                        variant="secondary"
                        size="lg"
                        disabled={busy}
                        onClick={() => setStatus(x.id, "completed")}
                      >
                        <Check /> {t("done")}
                      </Button>
                      {!isStaffOnly && (
                        <Button
                          variant="outline"
                          size="lg"
                          disabled={busy}
                          onClick={() => noShow(x.id)}
                        >
                          {t("no_show")}
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <BookingSheet
        item={open}
        askCancel={askCancel}
        onClose={() => {
          setOpenId(null);
          setAskCancel(false);
        }}
      />
    </div>
  );
}
