import { Banknote, StickyNote } from "lucide-react";

import { StatusPill } from "@/components/dallty/booking-status";
import { TimeRange } from "@/components/desk/desk-ui";
import { useDeskActions } from "@/components/desk/desk-provider";
import { Button } from "@/components/ui/button";
import { useDateFormat } from "@/hooks/use-date-format";
import { useTranslation } from "@/lib/i18n/hooks";
import { useChangeAppointment, useDesk, useServiceName, type Appointment } from "@/lib/desk";
import { cn } from "@/lib/utils";

/** One appointment in a list: when, who, what. The whole row opens it. */
export function AppointmentRow({ appointment: a }: { appointment: Appointment }) {
  const { t } = useTranslation("desk");
  const { isStaffOnly } = useDesk();
  const { open } = useDeskActions();
  const fd = useDateFormat();
  const serviceName = useServiceName();
  const off = a.status === "cancelled" || a.status === "no_show";
  return (
    <button
      type="button"
      onClick={() => open(a)}
      className="flex w-full items-center gap-4 p-4 text-start transition-colors hover:bg-secondary/60"
    >
      <span className={cn("w-12 shrink-0 tabular-nums", off && "text-muted-foreground")}>
        <span className="block text-lg font-semibold leading-tight">
          {fd(new Date(a.startsAt), "HH:mm")}
        </span>
        <span className="block text-sm text-muted-foreground">
          {fd(new Date(a.endsAt), "HH:mm")}
        </span>
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate font-semibold", off && "line-through")}>
          {a.customerName ?? t("client")}
        </span>
        <span className="block truncate text-muted-foreground">
          {serviceName(a)}
          {!isStaffOnly && a.staffName ? ` · ${a.staffName}` : ""}
        </span>
        <span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
          <StatusPill status={a.status} forStaff />
          {a.paymentStatus === "paid" && (
            <span className="inline-flex items-center gap-1">
              <Banknote aria-hidden className="size-4" />
              {t("paid")}
            </span>
          )}
          {a.notes && (
            <span className="inline-flex items-center gap-1">
              <StickyNote aria-hidden className="size-4" />
              {t("note")}
            </span>
          )}
        </span>
      </span>
    </button>
  );
}

export function AppointmentList({ appointments }: { appointments: Appointment[] }) {
  return (
    <ul className="divide-y overflow-hidden rounded-3xl border bg-card">
      {appointments.map((a) => (
        <li key={a.id}>
          <AppointmentRow appointment={a} />
        </li>
      ))}
    </ul>
  );
}

/** Somebody is waiting for a yes or a no: the only place with two big buttons. */
export function RequestCard({ appointment: a }: { appointment: Appointment }) {
  const { t } = useTranslation("desk");
  const { isStaffOnly } = useDesk();
  const { open } = useDeskActions();
  const fd = useDateFormat();
  const serviceName = useServiceName();
  const change = useChangeAppointment();
  return (
    <li className="flex flex-col rounded-3xl border bg-card p-4">
      <button type="button" onClick={() => open(a)} className="flex-1 text-start">
        <span className="block font-semibold first-letter:uppercase">
          {fd(new Date(a.startsAt), "EEEE d MMMM")}
          {" · "}
          <TimeRange from={a.startsAt} to={a.endsAt} />
        </span>
        <span className="mt-1 block text-lg font-semibold">{a.customerName ?? t("client")}</span>
        <span className="block text-muted-foreground">
          {serviceName(a)}
          {!isStaffOnly && a.staffName ? ` · ${a.staffName}` : ""}
        </span>
      </button>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <Button variant="outline" disabled={change.isPending} onClick={() => open(a, "cancel")}>
          {t("decline")}
        </Button>
        <Button
          variant="lime"
          disabled={change.isPending}
          onClick={() => change.mutate({ id: a.id, action: "accept" })}
        >
          {t("accept")}
        </Button>
      </div>
    </li>
  );
}
