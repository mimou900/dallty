import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  Check,
  NotebookPen,
  Phone,
  UserRound,
  UserX,
  Wallet,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { toast } from "sonner";

import { DayTime } from "@/components/admin/add-booking";
import { Choices } from "@/components/admin/form-parts";
import { PaymentForm } from "@/components/admin/payment-form";
import { StatusPill } from "@/components/dallty/booking-status";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { supabase } from "@/integrations/supabase/client";
import {
  money,
  useActiveCurrency,
  useBookingContacts,
  useManagedBookings,
  useManagedServices,
  useManagedStaff,
  useMyStaffRecord,
} from "@/lib/admin";
import { markNoShow } from "@/lib/booking-ops.functions";
import { dayKey, useDeskDate } from "@/lib/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { formatPhoneDisplay, telHref } from "@/lib/phone";
import { rescheduleMyAppointment } from "@/lib/staff-desk.functions";
import { cn } from "@/lib/utils";

type Row = NonNullable<ReturnType<typeof useManagedBookings>["data"]>[number];
type Contacts = ReturnType<typeof useBookingContacts>["data"];

export type BookingItem = {
  id: string;
  businessId: string;
  startsAt: string;
  endsAt: string;
  status: string;
  paid: string;
  price: number;
  note: string | null;
  client: string;
  phone: string | null;
  service: string;
  staffId: string;
  /** Only when the salon has several people. */
  staff: string | null;
};

/** Turns stored bookings into what the salon reads: names, not numbers. */
export function useBookingItem(businessIds: string[]) {
  const { t } = useTranslation("desk");
  const { isStaffOnly } = useMyStaffRecord();
  const services = useManagedServices(businessIds).data;
  const team = useManagedStaff(businessIds).data;
  return (b: Row, contacts: Contacts): BookingItem => ({
    id: b.id,
    businessId: b.business_id,
    startsAt: b.starts_at,
    endsAt: b.ends_at,
    status: b.status,
    paid: b.payment_status ?? "unpaid",
    price: Number(b.total_price ?? 0),
    note: b.notes,
    client: contacts?.[b.id]?.name || t("client"),
    phone: contacts?.[b.id]?.phone ?? null,
    service: services?.find((s) => s.id === b.service_id)?.name ?? "",
    staffId: b.staff_id,
    staff:
      !isStaffOnly && (team?.length ?? 0) > 1
        ? (team?.find((s) => s.id === b.staff_id)?.full_name ?? null)
        : null,
  });
}

/** Every change a salon can make to a booking. Says what happened and refreshes the lists. */
export function useBookingChanges(onSaved: () => void) {
  const { t } = useTranslation("desk");
  const queryClient = useQueryClient();
  const { isStaffOnly } = useMyStaffRecord();
  const [busy, setBusy] = useState(false);

  async function run(change: () => PromiseLike<unknown>, failed?: string) {
    setBusy(true);
    try {
      const result = await change();
      if (result && typeof result === "object" && "error" in result && result.error)
        throw result.error;
      toast.success(t("saved"));
      onSaved();
    } catch {
      toast.error(failed ?? t("error"));
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: ["admin-bookings"] });
      void queryClient.invalidateQueries({ queryKey: ["staff-desk"] });
    }
  }
  const update = (
    id: string,
    values: { status?: string; notes?: string | null; staff_id?: string },
    failed?: string,
  ) =>
    void run(
      () =>
        supabase
          .from("bookings")
          .update(values as never)
          .eq("id", id),
      failed,
    );

  return {
    busy,
    setStatus: (id: string, status: "confirmed" | "completed" | "cancelled") =>
      update(id, { status }),
    setNote: (id: string, note: string) => update(id, { notes: note.trim() || null }),
    setPerson: (id: string, staffId: string) =>
      update(id, { staff_id: staffId }, t("taken_person")),
    noShow: (id: string) => void run(() => markNoShow({ data: { bookingId: id } })),
    move(item: BookingItem, start: Date) {
      const length = +new Date(item.endsAt) - +new Date(item.startsAt);
      void run(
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
    },
  };
}

/** One booking, opened: who, when, and everything that can be done with it. */
export function BookingSheet({
  item,
  askCancel = false,
  onClose,
}: {
  item: BookingItem | null;
  /** Opened from "Refuse": start on the question. */
  askCancel?: boolean;
  onClose: () => void;
}) {
  return (
    <ResponsiveSheet
      open={Boolean(item)}
      onOpenChange={(open) => !open && onClose()}
      title={item?.client ?? ""}
    >
      {item && <BookingActions key={item.id} item={item} askCancel={askCancel} onClose={onClose} />}
    </ResponsiveSheet>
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
  askCancel,
  onClose,
}: {
  item: BookingItem;
  askCancel: boolean;
  onClose: () => void;
}) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const currency = useActiveCurrency();
  const { isStaffOnly } = useMyStaffRecord();
  const team = (useManagedStaff([item.businessId]).data ?? []).filter((s) => s.is_active);
  const {
    busy,
    setStatus,
    setNote: saveNote,
    setPerson,
    noShow,
    move,
  } = useBookingChanges(onClose);
  const start = new Date(item.startsAt);
  const pending = item.status === "pending";
  const active = pending || item.status === "confirmed";
  const [panel, setPanel] = useState<"move" | "note" | "cancel" | "person" | "pay" | null>(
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
          onClick={() => setStatus(item.id, "cancelled")}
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
        <p>{[item.service, money(item.price, currency), item.staff].filter(Boolean).join(" · ")}</p>
        {item.phone && (
          <p>
            <bdi dir="ltr">{formatPhoneDisplay(item.phone)}</bdi>
          </p>
        )}
        {item.status !== "confirmed" && (
          <div className="mt-2">
            <StatusPill status={item.status} forStaff />
          </div>
        )}
        {item.note && <p className="mt-2 rounded-2xl bg-muted p-3">{item.note}</p>}
      </div>

      {panel === "pay" ? (
        <PaymentForm item={item} onDone={onClose} onBack={() => setPanel(null)} />
      ) : panel === "person" ? (
        <div className="space-y-4">
          <Choices
            legend={t("with_who")}
            options={team.map((s) => ({ value: s.id, label: s.full_name }))}
            value={[item.staffId]}
            onToggle={(id) => (id === item.staffId ? setPanel(null) : setPerson(item.id, id))}
          />
          <Button variant="outline" size="lg" className="w-full" onClick={() => setPanel(null)}>
            {t("back")}
          </Button>
        </div>
      ) : panel === "move" ? (
        <div className="space-y-3">
          <DayTime day={day} time={time} onDay={setDay} onTime={setTime} />
          <Button
            variant="lime"
            size="lg"
            className="w-full"
            disabled={busy || !day}
            onClick={() => move(item, new Date(`${day}T${time}:00`))}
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
            onClick={() => saveNote(item.id, note)}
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
              onClick={() => setStatus(item.id, "confirmed")}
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
              onClick={() => setStatus(item.id, "completed")}
            />
          )}
          {!isStaffOnly &&
            ["confirmed", "completed"].includes(item.status) &&
            !["paid", "refunded"].includes(item.paid) && (
              <ActionRow icon={Wallet} label={t("pay_got")} onClick={() => setPanel("pay")} />
            )}
          {active && (
            <ActionRow icon={CalendarClock} label={t("move")} onClick={() => setPanel("move")} />
          )}
          {active && !isStaffOnly && team.length > 1 && (
            <ActionRow
              icon={UserRound}
              label={t("change_person")}
              onClick={() => setPanel("person")}
            />
          )}
          <ActionRow icon={NotebookPen} label={t("note")} onClick={() => setPanel("note")} />
          {!isStaffOnly && item.status === "confirmed" && start <= new Date() && (
            <ActionRow
              icon={UserX}
              label={t("no_show")}
              disabled={busy}
              onClick={() => noShow(item.id)}
            />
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
