import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { addDays, endOfDay, isSameDay, startOfDay } from "date-fns";
import {
  CalendarClock,
  CalendarDays,
  Check,
  NotebookPen,
  Phone,
  Plus,
  UserX,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";

import { DayTime, useAddBooking } from "@/components/admin/add-booking";
import { StatusPill } from "@/components/dallty/booking-status";
import { PropImage } from "@/components/dallty/prop-image";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { supabase } from "@/integrations/supabase/client";
import {
  money,
  useActiveCurrency,
  useBookingContacts,
  useManagedBookings,
  useManagedBusinesses,
  useManagedServices,
  useManagedStaff,
  useMyStaffRecord,
} from "@/lib/admin";
import { markNoShow } from "@/lib/booking-ops.functions";
import { dayFromKey, dayKey, useDeskDate } from "@/lib/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { formatPhoneDisplay, telHref } from "@/lib/phone";
import { rescheduleMyAppointment } from "@/lib/staff-desk.functions";
import { cn } from "@/lib/utils";

const DAYS_SHOWN = 14;

type Item = {
  id: string;
  startsAt: string;
  endsAt: string;
  status: string;
  price: number;
  note: string | null;
  client: string;
  phone: string | null;
  service: string;
  /** Only when the salon has several people. */
  staff: string | null;
};

/** The working day, for owners and professionals alike: who comes, at what time,
 *  and one tap to say what happened. Professionals only ever get their own day. */
export function DayBoard({ children }: { children?: ReactNode }) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const queryClient = useQueryClient();
  const addBooking = useAddBooking();
  const currency = useActiveCurrency();
  const { isStaffOnly } = useMyStaffRecord();

  const [day, setDay] = useState(() => startOfDay(new Date()));
  const [openId, setOpenId] = useState<string | null>(null);
  const [askCancel, setAskCancel] = useState(false);
  const [busy, setBusy] = useState(false);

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
  const services = useManagedServices(ids).data;
  const team = useManagedStaff(ids).data;

  const toItem = (b: NonNullable<typeof dayBookings.data>[number]): Item => {
    const contact = dayContacts?.[b.id] ?? waitingContacts?.[b.id];
    return {
      id: b.id,
      startsAt: b.starts_at,
      endsAt: b.ends_at,
      status: b.status,
      price: Number(b.total_price ?? 0),
      note: b.notes,
      client: contact?.name || t("client"),
      phone: contact?.phone ?? null,
      service: services?.find((s) => s.id === b.service_id)?.name ?? "",
      staff:
        !isStaffOnly && (team?.length ?? 0) > 1
          ? (team?.find((s) => s.id === b.staff_id)?.full_name ?? null)
          : null,
    };
  };

  const requests = (waiting.data ?? []).map(toItem);
  const items = (dayBookings.data ?? [])
    .filter((b) => ["confirmed", "completed", "no_show"].includes(b.status))
    .map(toItem);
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

  /** Runs one change, says what happened, and refreshes every list. */
  async function run(change: () => PromiseLike<{ error: unknown } | unknown>, failed?: string) {
    setBusy(true);
    try {
      const result = await change();
      if (result && typeof result === "object" && "error" in result && result.error)
        throw result.error;
      toast.success(t("saved"));
      setOpenId(null);
      setAskCancel(false);
    } catch {
      toast.error(failed ?? t("error"));
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: ["admin-bookings"] });
      void queryClient.invalidateQueries({ queryKey: ["staff-desk"] });
    }
  }
  const setStatus = (id: string, status: "confirmed" | "completed" | "cancelled") =>
    run(() => supabase.from("bookings").update({ status }).eq("id", id));

  function move(item: Item, start: Date) {
    const length = +new Date(item.endsAt) - +new Date(item.startsAt);
    return run(
      () =>
        isStaffOnly
          ? rescheduleMyAppointment({
              data: { bookingId: item.id, startsAt: start.toISOString() },
            })
          : supabase
              .from("bookings")
              .update({
                starts_at: start.toISOString(),
                ends_at: new Date(+start + length).toISOString(),
              })
              .eq("id", item.id),
      t("taken"),
    );
  }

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
                    onClick={() => void setStatus(x.id, "confirmed")}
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
                        onClick={() => void setStatus(x.id, "completed")}
                      >
                        <Check /> {t("done")}
                      </Button>
                      {!isStaffOnly && (
                        <Button
                          variant="outline"
                          size="lg"
                          disabled={busy}
                          onClick={() => void run(() => markNoShow({ data: { bookingId: x.id } }))}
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

      <ResponsiveSheet
        open={Boolean(open)}
        onOpenChange={(v) => {
          if (v) return;
          setOpenId(null);
          setAskCancel(false);
        }}
        title={open?.client ?? ""}
      >
        {open && (
          <BookingActions
            key={open.id}
            item={open}
            busy={busy}
            price={money(open.price, currency)}
            canMarkNoShow={!isStaffOnly}
            askCancel={askCancel}
            onStatus={(s) => void setStatus(open.id, s)}
            onNoShow={() => void run(() => markNoShow({ data: { bookingId: open.id } }))}
            onMove={(start) => void move(open, start)}
            onNote={(notes) =>
              void run(() =>
                supabase
                  .from("bookings")
                  .update({ notes: notes.trim() || null })
                  .eq("id", open.id),
              )
            }
          />
        )}
      </ResponsiveSheet>
    </div>
  );
}

function ActionRow({
  icon: Icon,
  label,
  onClick,
  href,
  danger,
  disabled,
}: {
  icon: LucideIcon;
  label: string;
  onClick?: () => void;
  href?: string;
  danger?: boolean;
  disabled?: boolean;
}) {
  const className = cn(
    "press flex min-h-14 w-full items-center gap-4 rounded-2xl border bg-card px-4 text-start text-lg font-semibold disabled:opacity-60",
    danger && "text-destructive",
  );
  const inside = (
    <>
      <Icon aria-hidden className="size-6 shrink-0" />
      {label}
    </>
  );
  return href ? (
    <a href={href} className={className}>
      {inside}
    </a>
  ) : (
    <button type="button" onClick={onClick} disabled={disabled} className={className}>
      {inside}
    </button>
  );
}

function BookingActions({
  item,
  busy,
  price,
  canMarkNoShow,
  askCancel,
  onStatus,
  onNoShow,
  onMove,
  onNote,
}: {
  item: Item;
  busy: boolean;
  price: string;
  canMarkNoShow: boolean;
  /** Opened from "Refuse": start on the question. */
  askCancel: boolean;
  onStatus: (status: "confirmed" | "completed" | "cancelled") => void;
  onNoShow: () => void;
  onMove: (start: Date) => void;
  onNote: (note: string) => void;
}) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const start = new Date(item.startsAt);
  const pending = item.status === "pending";
  const active = pending || item.status === "confirmed";
  const [panel, setPanel] = useState<"move" | "note" | "cancel" | null>(
    askCancel ? "cancel" : null,
  );
  const [day, setDay] = useState(() => dayKey(start));
  const [time, setTime] = useState(
    () =>
      `${String(start.getHours()).padStart(2, "0")}:${String(start.getMinutes()).padStart(2, "0")}`,
  );
  const [note, setNote] = useState(item.note ?? "");
  const call = telHref(item.phone);

  if (panel === "cancel")
    return (
      <div className="space-y-3 pb-4">
        <p className="text-h3">{t("cancel_q")}</p>
        <p className="text-lg">{t("cancel_help")}</p>
        <Button
          variant="destructive"
          size="lg"
          className="w-full"
          disabled={busy}
          onClick={() => onStatus("cancelled")}
        >
          {t("yes_cancel")}
        </Button>
        <Button variant="outline" size="lg" className="w-full" onClick={() => setPanel(null)}>
          {t("back")}
        </Button>
      </div>
    );

  return (
    <div className="space-y-4 pb-4">
      <div className="text-lg">
        <p className="font-semibold">
          {show.day(start)} · {show.time(start)}
        </p>
        <p>{[item.service, price, item.staff].filter(Boolean).join(" · ")}</p>
        {item.phone && (
          <p>
            <bdi dir="ltr">{formatPhoneDisplay(item.phone)}</bdi>
          </p>
        )}
        {item.note && <p className="mt-2 rounded-2xl bg-muted p-3">{item.note}</p>}
      </div>

      {panel === "move" ? (
        <div className="space-y-3">
          <DayTime day={day} time={time} onDay={setDay} onTime={setTime} />
          <Button
            variant="lime"
            size="lg"
            className="w-full"
            disabled={busy || !day}
            onClick={() => onMove(new Date(`${day}T${time}:00`))}
          >
            {t("save")}
          </Button>
          <Button variant="outline" size="lg" className="w-full" onClick={() => setPanel(null)}>
            {t("back")}
          </Button>
        </div>
      ) : panel === "note" ? (
        <div className="space-y-3">
          <label className="block font-semibold">
            {t("note")}
            <textarea
              autoFocus
              rows={3}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="field mt-2 h-auto py-3 text-lg"
            />
          </label>
          <Button
            variant="lime"
            size="lg"
            className="w-full"
            disabled={busy}
            onClick={() => onNote(note)}
          >
            {t("save")}
          </Button>
          <Button variant="outline" size="lg" className="w-full" onClick={() => setPanel(null)}>
            {t("back")}
          </Button>
        </div>
      ) : (
        <div className="space-y-2">
          {pending && (
            <Button
              variant="lime"
              size="lg"
              className="w-full"
              disabled={busy}
              onClick={() => onStatus("confirmed")}
            >
              <Check /> {t("accept")}
            </Button>
          )}
          {call && <ActionRow icon={Phone} label={t("call")} href={call} />}
          {item.status === "confirmed" && (
            <ActionRow
              icon={Check}
              label={t("done")}
              disabled={busy}
              onClick={() => onStatus("completed")}
            />
          )}
          {active && (
            <ActionRow icon={CalendarClock} label={t("move")} onClick={() => setPanel("move")} />
          )}
          <ActionRow icon={NotebookPen} label={t("note")} onClick={() => setPanel("note")} />
          {canMarkNoShow && item.status === "confirmed" && start <= new Date() && (
            <ActionRow icon={UserX} label={t("no_show")} disabled={busy} onClick={onNoShow} />
          )}
          {active && (
            <ActionRow
              icon={X}
              danger
              label={t(pending ? "refuse" : "cancel")}
              onClick={() => setPanel("cancel")}
            />
          )}
        </div>
      )}
    </div>
  );
}
