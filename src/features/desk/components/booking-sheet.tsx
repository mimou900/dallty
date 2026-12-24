import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  CalendarClock,
  Check,
  Note,
  Phone,
  User,
  UserX,
  Wallet,
  X,
  type Icon,
} from "@/components/icons";
import { toast } from "sonner";
import { Choices } from "@/features/desk/components/form-parts";
import { ClientTags } from "@/features/desk/components/client-tags";
import { FreeTimes } from "@/features/desk/components/free-times";
import { PaymentForm } from "@/features/desk/components/payment-form";
import { StatusPill } from "@/features/booking/components/booking-status";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { FullPage } from "@/components/ui/full-page";
import { money, useActiveCurrency } from "@/features/desk/queries/businesses";
import { useManagedStaff, useMyPlaces } from "@/features/desk/queries/staff";
import { changeAppointment, markNoShow } from "@/features/booking/api/booking-ops.functions";
import { sendSoon } from "@/features/notifications/send-soon";
import { useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { formatPhoneDisplay, telHref } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { type BookingItem } from "@/features/desk/use-booking-item";

type Panel = "move" | "note" | "cancel" | "person" | "pay";

type Change = { bookingId: string } & (
  | { action: "accept" | "cancel" | "complete" }
  | { action: "move"; startsAt: string; staffId: string }
  | { action: "note"; note: string }
);

/** Every change a salon can make to a booking. Says what happened and refreshes the lists. */
export function useBookingChanges(onSaved: () => void) {
  const { t } = useTranslation("desk");
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  async function run(change: () => Promise<unknown>) {
    setBusy(true);
    try {
      await change();
      sendSoon();
      toast.success(t("saved"));
      onSaved();
    } catch (err) {
      const code = err instanceof Error ? err.message : "";
      toast.error(
        t(
          code.includes("SLOT_UNAVAILABLE")
            ? "taken"
            : code.includes("SPECIALIST_UNAVAILABLE")
              ? "taken_person"
              : "error",
        ),
      );
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: ["admin-bookings"] });
      void queryClient.invalidateQueries({ queryKey: ["staff-desk"] });
      void queryClient.invalidateQueries({ queryKey: ["slots"] });
    }
  }
  const save = (data: Change) => void run(() => changeAppointment({ data }));
  const ACTION = { confirmed: "accept", completed: "complete", cancelled: "cancel" } as const;

  return {
    busy,
    setStatus: (bookingId: string, status: keyof typeof ACTION) =>
      save({ bookingId, action: ACTION[status] }),
    setNote: (bookingId: string, note: string) =>
      save({ bookingId, action: "note", note: note.trim() }),
    noShow: (bookingId: string) => void run(() => markNoShow({ data: { bookingId } })),
    /** Another time, another person, or both. */
    move: (item: BookingItem, start: Date, staffId = item.staffId) =>
      save({ bookingId: item.id, action: "move", startsAt: start.toISOString(), staffId }),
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
  const [panel, setPanel] = useState<Panel | null>(null);
  // Another booking opened: start again from its first screen.
  const [shown, setShown] = useState<string | undefined>();
  if (item?.id !== shown) {
    setShown(item?.id);
    setPanel(item && askCancel ? "cancel" : null);
  }
  return (
    <FullPage
      open={Boolean(item)}
      onOpenChange={(open) => !open && onClose()}
      onBack={panel && !askCancel ? () => setPanel(null) : undefined}
      title={item?.client ?? ""}
    >
      {item && (
        <BookingActions
          key={item.id}
          item={item}
          panel={panel}
          setPanel={setPanel}
          onClose={onClose}
        />
      )}
    </FullPage>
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
  icon: Icon;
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
  panel,
  setPanel,
  onClose,
}: {
  item: BookingItem;
  panel: Panel | null;
  setPanel: (panel: Panel | null) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const currency = useActiveCurrency();
  const { isStaffOnly } = useMyPlaces();
  const team = (useManagedStaff([item.businessId]).data ?? []).filter((s) => s.is_active);
  const { busy, setStatus, setNote: saveNote, noShow, move } = useBookingChanges(onClose);
  const start = new Date(item.startsAt);
  const pending = item.status === "pending";
  const active = pending || item.status === "confirmed";
  const [newStart, setNewStart] = useState<Date | null>(null);
  const [note, setNote] = useState(item.note ?? "");
  const call = telHref(item.phone);

  if (panel === "cancel")
    return (
      <div className="flex flex-1 flex-col gap-3">
        <p className="text-h3">{t("cancel_q")}</p>
        <p className="text-lg">{t("cancel_help")}</p>
        <ActionBar>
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
        </ActionBar>
      </div>
    );

  return (
    <div className="flex flex-1 flex-col gap-4">
      <div className="rounded-3xl bg-secondary p-4 text-lg">
        <p className="text-3xl font-semibold tabular-nums">{show.time(start)}</p>
        <p className="font-semibold first-letter:uppercase">{show.day(start)}</p>
        <p>{[item.service, money(item.price, currency), item.staff].filter(Boolean).join(" · ")}</p>
        {item.phone && (
          <p>
            <bdi dir="ltr">{formatPhoneDisplay(item.phone)}</bdi>
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <StatusPill status={item.status} forStaff />
          <ClientTags tags={item.tags} paid={item.paid === "paid"} />
        </div>
        {item.note && <p className="mt-2 rounded-2xl bg-card p-3 text-foreground">{item.note}</p>}
      </div>

      {panel === "pay" ? (
        <PaymentForm item={item} onDone={onClose} />
      ) : panel === "person" ? (
        <Choices
          legend={t("with_who")}
          options={team.map((s) => ({ value: s.id, label: s.full_name }))}
          value={[item.staffId]}
          onToggle={(id) => (id === item.staffId ? setPanel(null) : move(item, start, id))}
        />
      ) : panel === "move" ? (
        <>
          <FreeTimes
            staffId={item.staffId}
            serviceId={item.serviceId}
            from={start}
            value={newStart}
            onChange={setNewStart}
          />
          <ActionBar>
            <Button
              variant="lime"
              size="lg"
              className="w-full"
              disabled={busy || !newStart}
              onClick={() => newStart && move(item, newStart)}
            >
              {t("save")}
              {newStart && ` · ${show.shortDay(newStart)} ${show.time(newStart)}`}
            </Button>
          </ActionBar>
        </>
      ) : panel === "note" ? (
        <>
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
          <ActionBar>
            <Button
              variant="lime"
              size="lg"
              className="w-full"
              disabled={busy}
              onClick={() => saveNote(item.id, note)}
            >
              {t("save")}
            </Button>
          </ActionBar>
        </>
      ) : (
        <div className="space-y-2 pb-6">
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
            <ActionRow icon={User} label={t("change_person")} onClick={() => setPanel("person")} />
          )}
          <ActionRow icon={Note} label={t("note")} onClick={() => setPanel("note")} />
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
      {!panel && pending && (
        <ActionBar>
          <Button
            variant="lime"
            size="lg"
            className="w-full"
            disabled={busy}
            onClick={() => setStatus(item.id, "confirmed")}
          >
            <Check /> {t("accept")}
          </Button>
        </ActionBar>
      )}
    </div>
  );
}
