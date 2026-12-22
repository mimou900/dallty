import { useState } from "react";
import {
  Banknote,
  CalendarClock,
  CalendarPlus,
  ChevronRight,
  MessageSquare,
  Phone,
  Undo2,
  X,
  type LucideIcon,
} from "lucide-react";

import { CashPaymentForm } from "@/components/admin/cash-payment-dialog";
import { StatusPill } from "@/components/dallty/booking-status";
import { useDeskActions } from "@/components/desk/desk-provider";
import { Choices, TimeRange } from "@/components/desk/desk-ui";
import { SlotPicker } from "@/components/desk/slot-picker";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { useDateFormat } from "@/hooks/use-date-format";
import { useManagedStaff, useStaffServices } from "@/lib/admin";
import { useChangeAppointment, useDesk, useServiceName, type Appointment } from "@/lib/desk";
import { useTranslation } from "@/lib/i18n/hooks";
import { formatPhoneDisplay, telHref } from "@/lib/phone";
import { cn } from "@/lib/utils";

export type SheetStep = "details" | "move" | "cancel" | "pay";

/** Everything about one appointment, and everything one can do with it. The likely next
 *  step is the big button at the bottom; the rest is a plain list. */
export function AppointmentSheet({
  appointment: a,
  initialStep,
  open,
  onOpenChange,
}: {
  appointment: Appointment;
  initialStep: SheetStep;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation("desk");
  const fd = useDateFormat();
  const serviceName = useServiceName();
  const desk = useDesk();
  const { add } = useDeskActions();
  const [step, setStep] = useState<SheetStep>(initialStep);
  const [note, setNote] = useState(a.notes ?? "");
  const [savedNote, setSavedNote] = useState(a.notes ?? "");
  const [slot, setSlot] = useState<Date | null>(null);
  const [staffId, setStaffId] = useState(a.staffId);
  const change = useChangeAppointment(() => onOpenChange(false));
  const changeNote = useChangeAppointment(() => setSavedNote(note.trim()));

  const active = a.status === "pending" || a.status === "confirmed";
  const started = new Date(a.startsAt) <= new Date();
  const tel = telHref(a.customerPhone);
  const act = (action: "accept" | "cancel" | "complete" | "reopen" | "no_show") =>
    change.mutate({ id: a.id, action });

  const back = () => setStep("details");
  const title = {
    details: t("appointment"),
    move: t("move_appointment"),
    cancel: a.status === "pending" ? t("decline_title") : t("cancel_title"),
    pay: t("take_payment"),
  }[step];

  const footer =
    step === "move" ? (
      <Button
        variant="lime"
        size="lg"
        className="w-full"
        disabled={!slot || change.isPending}
        onClick={() =>
          slot &&
          change.mutate({
            id: a.id,
            action: "move",
            startsAt: slot.toISOString(),
            staffId: staffId !== a.staffId ? staffId : undefined,
          })
        }
      >
        {slot ? t("move_to", { when: fd(slot, "EEE d MMM, HH:mm") }) : t("choose_time")}
      </Button>
    ) : step === "cancel" ? (
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" size="lg" className="px-3" onClick={back}>
          {t("go_back")}
        </Button>
        <Button
          variant="destructive"
          size="lg"
          className="px-3"
          disabled={change.isPending}
          onClick={() => act("cancel")}
        >
          {a.status === "pending" ? t("decline") : t("yes_cancel")}
        </Button>
      </div>
    ) : step === "details" && a.status === "pending" ? (
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" size="lg" onClick={() => setStep("cancel")}>
          {t("decline")}
        </Button>
        <Button variant="lime" size="lg" disabled={change.isPending} onClick={() => act("accept")}>
          {t("accept")}
        </Button>
      </div>
    ) : step === "details" && a.status === "confirmed" && started ? (
      <div className={cn("grid gap-2", !desk.isStaffOnly && "grid-cols-2")}>
        {/* Reserved to owners and the front desk by the server. */}
        {!desk.isStaffOnly && (
          <Button
            variant="outline"
            size="lg"
            className="px-3"
            disabled={change.isPending}
            onClick={() => act("no_show")}
          >
            {t("didnt_come")}
          </Button>
        )}
        <Button
          variant="lime"
          size="lg"
          disabled={change.isPending}
          onClick={() => act("complete")}
        >
          {t("mark_done")}
        </Button>
      </div>
    ) : undefined;

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      onBack={step === "details" ? undefined : back}
      footer={footer}
      tall={step === "move"}
    >
      {step === "details" && (
        <div className="space-y-5 pb-4">
          <div>
            <StatusPill status={a.status} forStaff />
            {a.status === "pending" && <p className="mt-2">{t("waiting_for_you")}</p>}
          </div>

          <div>
            <p className="text-h3">{a.customerName ?? t("client")}</p>
            {a.customerPhone && (
              <p dir="ltr" className="text-muted-foreground rtl:text-end">
                {formatPhoneDisplay(a.customerPhone)}
              </p>
            )}
            {tel && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Button asChild variant="secondary">
                  <a href={tel}>
                    <Phone />
                    {t("call")}
                  </a>
                </Button>
                <Button asChild variant="secondary">
                  <a href={tel.replace(/^tel:/, "sms:")}>
                    <MessageSquare />
                    {t("message")}
                  </a>
                </Button>
              </div>
            )}
          </div>

          <dl className="divide-y rounded-2xl border px-4">
            <Detail label={t("when")}>
              <span className="inline-block first-letter:uppercase">
                {fd(new Date(a.startsAt), "EEEE d MMMM")}
              </span>
              <br />
              <TimeRange from={a.startsAt} to={a.endsAt} />
            </Detail>
            <Detail label={t("service")}>{serviceName(a)}</Detail>
            {!desk.isStaffOnly && <Detail label={t("with")}>{a.staffName}</Detail>}
            <Detail label={t("price")}>
              {desk.money(a.totalPrice)}
              {a.paymentStatus === "paid" && (
                <span className="text-muted-foreground"> · {t("paid")}</span>
              )}
            </Detail>
            <Detail label={t("booking_number")}>
              <bdi dir="ltr">{a.reference}</bdi>
            </Detail>
          </dl>

          <div>
            <label htmlFor="desk-note" className="mb-1.5 block text-sm font-semibold">
              {t("note")}
            </label>
            <textarea
              id="desk-note"
              rows={2}
              maxLength={1000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder={t("note_hint")}
              className="field"
            />
            {note.trim() !== savedNote && (
              <Button
                className="mt-2"
                disabled={changeNote.isPending}
                onClick={() => changeNote.mutate({ id: a.id, action: "note", note: note.trim() })}
              >
                {t("save_note")}
              </Button>
            )}
          </div>

          <ul className="divide-y overflow-hidden rounded-2xl border">
            {active && (
              <Action icon={CalendarClock} onClick={() => setStep("move")}>
                {t("move_appointment")}
              </Action>
            )}
            {desk.canTakePayment &&
              a.paymentStatus !== "paid" &&
              (a.status === "confirmed" || a.status === "completed") && (
                <Action icon={Banknote} onClick={() => setStep("pay")}>
                  {t("take_payment")}
                </Action>
              )}
            <Action
              icon={CalendarPlus}
              onClick={() =>
                add({
                  serviceIds: [a.serviceId],
                  staffId: a.staffId,
                  client: {
                    id: a.customerId,
                    name: a.customerName ?? "",
                    phone: a.customerPhone,
                  },
                })
              }
            >
              {t("book_again")}
            </Action>
            {(a.status === "completed" || a.status === "no_show") && (
              <Action icon={Undo2} onClick={() => act("reopen")}>
                {t("put_back")}
              </Action>
            )}
            {a.status === "confirmed" && (
              <Action icon={X} danger onClick={() => setStep("cancel")}>
                {t("cancel_appointment")}
              </Action>
            )}
          </ul>
        </div>
      )}

      {step === "move" && (
        <MoveStep
          appointment={a}
          staffId={staffId}
          onStaff={(id) => (setStaffId(id), setSlot(null))}
          slot={slot}
          onSlot={setSlot}
        />
      )}

      {step === "cancel" && (
        <div className="space-y-3 pb-4">
          <p>{t("cancel_body")}</p>
          <div className="rounded-2xl bg-secondary p-4">
            <p className="font-semibold">{a.customerName ?? t("client")}</p>
            <p>{serviceName(a)}</p>
            <p className="first-letter:uppercase">
              {fd(new Date(a.startsAt), "EEEE d MMMM, HH:mm")}
            </p>
          </div>
        </div>
      )}

      {step === "pay" && (
        <CashPaymentForm
          bookingId={a.id}
          expectedAmount={a.totalPrice}
          currency={desk.currency}
          onDone={() => onOpenChange(false)}
        />
      )}
    </ResponsiveSheet>
  );
}

function MoveStep({
  appointment: a,
  staffId,
  onStaff,
  slot,
  onSlot,
}: {
  appointment: Appointment;
  staffId: string;
  onStaff: (id: string) => void;
  slot: Date | null;
  onSlot: (slot: Date | null) => void;
}) {
  const { t } = useTranslation("desk");
  const { business, isStaffOnly } = useDesk();
  const staff = useManagedStaff(business ? [business.id] : []);
  const links = useStaffServices(business ? [business.id] : []);
  const can = (staff.data ?? []).filter(
    (s) =>
      s.id === a.staffId ||
      (s.is_active && links.data?.some((l) => l.staff_id === s.id && l.service_id === a.serviceId)),
  );
  return (
    <div className="space-y-5 pb-4">
      {!isStaffOnly && can.length > 1 && (
        <Choices
          label={t("with")}
          value={staffId}
          onChange={onStaff}
          options={can.map((s) => ({ value: s.id, label: s.full_name }))}
        />
      )}
      <SlotPicker
        key={staffId}
        staffId={staffId}
        branchId={a.branchId}
        serviceId={a.serviceId}
        value={slot}
        onChange={onSlot}
      />
    </div>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-6 py-3">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className="min-w-0 text-end font-medium">{children}</dd>
    </div>
  );
}

function Action({
  icon: Icon,
  onClick,
  danger,
  children,
}: {
  icon: LucideIcon;
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        className={cn(
          "flex min-h-13 w-full items-center gap-3 px-4 text-start font-medium hover:bg-secondary",
          danger && "text-destructive",
        )}
      >
        <Icon aria-hidden className="size-5 shrink-0" />
        <span className="flex-1">{children}</span>
        <ChevronRight aria-hidden className="size-4 shrink-0 opacity-50 rtl:rotate-180" />
      </button>
    </li>
  );
}
