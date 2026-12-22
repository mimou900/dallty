import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { addDays, endOfDay, isSameDay, startOfDay } from "date-fns";
import { CalendarDays, Check, Phone, Plus } from "lucide-react";

import { useAddBooking } from "@/components/admin/add-booking";
import { BookingSheet, useBookingChanges, useBookingItem } from "@/components/admin/booking-sheet";
import { StatusPill } from "@/components/dallty/booking-status";
import { PropImage } from "@/components/dallty/prop-image";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import {
  useBookingContacts,
  useManagedBookings,
  useManagedBusinesses,
  useMyStaffRecord,
} from "@/lib/admin";
import { dayFromKey, dayKey, useDeskDate } from "@/lib/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { telHref } from "@/lib/phone";
import { cn } from "@/lib/utils";

const DAYS_SHOWN = 14;

/** The working day, for owners and professionals alike: who comes, at what time,
 *  and one tap to say what happened. Professionals only ever get their own day. */
export function DayBoard({ children, start }: { children?: ReactNode; start?: Date }) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const queryClient = useQueryClient();
  const addBooking = useAddBooking();
  const { isStaffOnly } = useMyStaffRecord();

  const [day, setDay] = useState(() => startOfDay(start ?? new Date()));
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
  const inStrip = day >= today && day < addDays(today, DAYS_SHOWN);

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      {children}

      {requests.length > 0 && (
        <section className="rounded-3xl bg-pink-soft p-4">
          <h2 className="mb-3 text-h3">
            {t("new_requests")} · {requests.length}
          </h2>
          <ul className="space-y-3">
            {requests.map((x) => (
              <li key={x.id} className="rounded-2xl bg-card p-4">
                <button
                  type="button"
                  onClick={() => setOpenId(x.id)}
                  className="block w-full text-start"
                >
                  <span className="block text-lg font-semibold">{x.client}</span>
                  <span className="block">{[x.service, x.staff].filter(Boolean).join(" · ")}</span>
                  <span className="mt-1 block font-semibold">
                    {show.shortDay(x.startsAt)} · {show.time(x.startsAt)}
                  </span>
                </button>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button
                    variant="lime"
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
        <h1 className="text-h1 first-letter:uppercase">{title}</h1>
        <p className="mt-1 text-lg">
          {!isSameDay(day, today) && !isSameDay(day, addDays(today, 1))
            ? ""
            : `${show.day(day)} · `}
          {t("count", { v1: items.length })}
        </p>

        <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
          {Array.from({ length: DAYS_SHOWN }, (_, i) => addDays(today, i)).map((d) => {
            const on = isSameDay(d, day);
            return (
              <button
                key={dayKey(d)}
                type="button"
                aria-pressed={on}
                aria-label={show.day(d)}
                onClick={() => setDay(d)}
                className={cn(
                  "press flex h-18 w-15 shrink-0 flex-col items-center justify-center rounded-2xl border",
                  on ? "border-primary bg-primary text-primary-foreground" : "bg-card",
                )}
              >
                <span className="text-sm">{show.weekday(d, "short")}</span>
                <span className="text-xl font-semibold">{d.getDate()}</span>
              </button>
            );
          })}
          <label
            className={cn(
              "relative flex h-18 shrink-0 flex-col items-center justify-center rounded-2xl border px-4 text-sm font-semibold",
              inStrip ? "bg-card" : "border-primary bg-primary text-primary-foreground",
            )}
          >
            <CalendarDays className="mb-1 size-5" />
            {t("other_day")}
            <input
              type="date"
              value={dayKey(day)}
              onClick={(e) => e.currentTarget.showPicker?.()}
              onChange={(e) => e.target.value && setDay(dayFromKey(e.target.value))}
              className="absolute inset-0 cursor-pointer opacity-0"
            />
          </label>
        </div>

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
          <div className="mt-4 space-y-3">
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-24 animate-pulse rounded-3xl bg-muted" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="mt-6 flex flex-col items-center text-center">
            <PropImage name="chair" className="size-44" />
            <p className="mt-2 text-h3">{t("empty")}</p>
            <Button variant="lime" size="lg" className="mt-4" onClick={addBooking}>
              <Plus /> {t("add")}
            </Button>
          </div>
        ) : (
          <ul className="mt-4 space-y-3">
            {items.map((x) => {
              const active = x.status === "confirmed";
              const started = new Date(x.startsAt) <= new Date();
              const call = telHref(x.phone);
              return (
                <li
                  key={x.id}
                  className={cn("rounded-3xl border bg-card p-4", !active && "bg-muted")}
                >
                  <div className="flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => setOpenId(x.id)}
                      className="flex min-w-0 flex-1 items-start gap-4 text-start"
                    >
                      <span className="shrink-0 text-xl font-semibold tabular-nums">
                        {show.time(x.startsAt)}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-lg font-semibold">{x.client}</span>
                        <span className="block">
                          {[x.service, x.staff].filter(Boolean).join(" · ")}
                        </span>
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
                        variant="lime"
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
