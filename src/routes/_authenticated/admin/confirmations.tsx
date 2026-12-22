import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { addDays, startOfDay } from "date-fns";
import { Phone } from "lucide-react";
import { toast } from "sonner";

import { EmptyState } from "@/components/dallty/empty-state";
import { useDeskActions } from "@/components/desk/desk-provider";
import { Choices, DeskHeader, ListLoading, LoadFailed } from "@/components/desk/desk-ui";
import { Button } from "@/components/ui/button";
import { useDateFormat } from "@/hooks/use-date-format";
import { recordConfirmationCall } from "@/lib/booking-ops.functions";
import {
  useAgenda,
  useDeskError,
  useRefreshAppointments,
  useServiceName,
  type Appointment,
} from "@/lib/desk";
import { useTranslation } from "@/lib/i18n/hooks";
import { formatPhoneDisplay, telHref } from "@/lib/phone";

export const Route = createFileRoute("/_authenticated/admin/confirmations")({
  head: () => ({ meta: [{ title: "Clients to call — Dallty" }] }),
  component: CallsPage,
});

type Show = "pending" | "unreachable" | "confirmed";

/** Clients to phone before their appointment, for salons that turned this on. */
function CallsPage() {
  const { t } = useTranslation("desk");
  const [show, setShow] = useState<Show>("pending");
  const range = useMemo(() => {
    const today = startOfDay(new Date());
    return { from: today, to: addDays(today, 60) };
  }, []);
  const query = useAgenda(range.from, range.to, "confirmed");
  const now = new Date();
  const rows = (query.data ?? []).filter(
    (a) => a.confirmationStatus === show && new Date(a.startsAt) > now,
  );

  return (
    <>
      <DeskHeader title={t("nav_calls")} subtitle={t("calls_help")} />
      <Choices
        className="mb-5"
        label={t("nav_calls")}
        value={show}
        onChange={setShow}
        options={[
          { value: "pending", label: t("calls_todo") },
          { value: "unreachable", label: t("calls_no_answer") },
          { value: "confirmed", label: t("calls_coming") },
        ]}
      />
      {query.isError ? (
        <LoadFailed onRetry={() => void query.refetch()} />
      ) : query.isPending ? (
        <ListLoading />
      ) : !rows.length ? (
        <EmptyState prop="celebrate" title={t("calls_empty")} subtitle={t("calls_empty_help")} />
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
          {rows.map((a) => (
            <CallCard key={a.id} appointment={a} done={show === "confirmed"} />
          ))}
        </ul>
      )}
    </>
  );
}

function CallCard({ appointment: a, done }: { appointment: Appointment; done: boolean }) {
  const { t } = useTranslation("desk");
  const fd = useDateFormat();
  const serviceName = useServiceName();
  const { open } = useDeskActions();
  const refresh = useRefreshAppointments();
  const explain = useDeskError();
  const record = useServerFn(recordConfirmationCall);
  const save = useMutation({
    mutationFn: (outcome: "confirmed" | "no_answer") =>
      record({ data: { bookingId: a.id, outcome } }),
    onSuccess: () => toast.success(t("call_saved")),
    onError: (e) => toast.error(explain(e)),
    onSettled: refresh,
  });
  const tel = telHref(a.customerPhone);
  return (
    <li className="flex flex-col rounded-3xl border bg-card p-4">
      <button type="button" onClick={() => open(a)} className="flex-1 text-start">
        <span className="block text-lg font-semibold">{a.customerName ?? t("client")}</span>
        <span className="block first-letter:uppercase">
          {fd(new Date(a.startsAt), "EEEE d MMMM, HH:mm")}
        </span>
        <span className="block text-muted-foreground">
          {serviceName(a)} · {a.staffName}
        </span>
      </button>
      {tel && (
        <Button asChild variant="secondary" className="mt-3 w-full">
          <a href={tel}>
            <Phone />
            <bdi dir="ltr">{formatPhoneDisplay(a.customerPhone)}</bdi>
          </a>
        </Button>
      )}
      {!done && (
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            className="px-3"
            disabled={save.isPending}
            onClick={() => save.mutate("no_answer")}
          >
            {t("calls_no_answer")}
          </Button>
          <Button
            variant="lime"
            className="px-3"
            disabled={save.isPending}
            onClick={() => save.mutate("confirmed")}
          >
            {t("calls_coming")}
          </Button>
        </div>
      )}
    </li>
  );
}
