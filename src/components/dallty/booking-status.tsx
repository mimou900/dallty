import { CalendarCheck2, Check, CircleSlash, Hourglass, X, type LucideIcon } from "lucide-react";

import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { cn } from "@/lib/utils";

type BookingKey = NamespaceKeyMap["booking"];

/** One look per status everywhere: a shape, a colour and plain words, so no one
 *  has to know what a colour means. Green = done, yellow = wait, red = off. */
const STATUS: Record<
  string,
  { icon: LucideIcon; tone: string; label: BookingKey; staffLabel: BookingKey; help: BookingKey }
> = {
  confirmed: {
    icon: Check,
    tone: "bg-primary text-primary-foreground",
    label: "customer_status.confirmed",
    staffLabel: "status.confirmed",
    help: "customer_status_help.confirmed",
  },
  pending: {
    icon: Hourglass,
    tone: "bg-[#ffe08a] text-[#3d2c00]",
    label: "customer_status.pending",
    staffLabel: "status.pending",
    help: "customer_status_help.pending",
  },
  cancelled: {
    icon: X,
    tone: "bg-destructive/12 text-destructive",
    label: "customer_status.cancelled",
    staffLabel: "status.cancelled",
    help: "customer_status_help.cancelled",
  },
  no_show: {
    icon: CircleSlash,
    tone: "bg-destructive/12 text-destructive",
    label: "customer_status.no_show",
    staffLabel: "status.no_show",
    help: "customer_status_help.no_show",
  },
  completed: {
    icon: CalendarCheck2,
    tone: "bg-secondary text-foreground",
    label: "customer_status.completed",
    staffLabel: "status.completed",
    help: "customer_status_help.completed",
  },
};

export function useBookingStatusLabel(forStaff = false) {
  const { t } = useTranslation("booking");
  return (status: string) => {
    const s = STATUS[status] ?? STATUS.completed;
    return t(forStaff ? s.staffLabel : s.label);
  };
}

export function StatusPill({ status, forStaff }: { status: string; forStaff?: boolean }) {
  const label = useBookingStatusLabel(forStaff);
  const { icon: Icon, tone } = STATUS[status] ?? STATUS.completed;
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center gap-1.5 rounded-full py-1 pe-3 ps-2 text-sm font-semibold",
        tone,
      )}
    >
      <Icon aria-hidden className="size-4" strokeWidth={2.5} />
      {label(status)}
    </span>
  );
}

/** The status said in a full sentence: what it means and what to do now. */
export function StatusBanner({ status, className }: { status: string; className?: string }) {
  const { t } = useTranslation("booking");
  const { icon: Icon, tone, label, help } = STATUS[status] ?? STATUS.completed;
  return (
    <div className={cn("flex items-start gap-3 p-4", tone, className)}>
      <Icon aria-hidden className="mt-0.5 size-6 shrink-0" strokeWidth={2.5} />
      <div>
        <p className="text-lg font-semibold leading-snug">{t(label)}</p>
        <p className="mt-0.5">{t(help)}</p>
      </div>
    </div>
  );
}
