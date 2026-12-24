import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { addDays, startOfDay } from "date-fns";
import { Check, Phone, PhoneMissed } from "@/components/icons";
import { toast } from "sonner";

import { ClientTags } from "@/features/desk/components/client-tags";
import { BookingSheet } from "@/features/desk/components/booking-sheet";
import { useBookingItem } from "@/features/desk/use-booking-item";
import { ListState, Tabs } from "@/features/desk/components/form-parts";
import { Button } from "@/components/ui/button";
import { useManagedBusinesses } from "@/features/desk/queries/businesses";
import { useBookingContacts, useManagedBookings } from "@/features/desk/queries/bookings";
import { sendSoon } from "@/features/notifications/send-soon";
import { recordConfirmationCall } from "@/features/booking/api/booking-ops.functions";
import { useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { telHref } from "@/lib/phone";

export const Route = createFileRoute("/_authenticated/admin/confirmations")({
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: CallsPage,
});

/** Who to call before they come: call, then say what they answered. */
function CallsPage() {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const queryClient = useQueryClient();
  const businesses = useManagedBusinesses();
  const ids = useMemo(() => (businesses.data ?? []).map((b) => b.id), [businesses.data]);
  const [when, setWhen] = useState<"today" | "later">("today");
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const range = useMemo(() => {
    const today = startOfDay(new Date());
    return when === "today"
      ? { from: today.toISOString(), to: addDays(today, 1).toISOString() }
      : { from: addDays(today, 1).toISOString(), to: addDays(today, 30).toISOString() };
  }, [when]);
  const bookings = useManagedBookings(ids, range.from, range.to, "confirmed");
  const contacts = useBookingContacts(ids, range.from, range.to).data;
  const toItem = useBookingItem(ids);
  const rows = (bookings.data ?? [])
    .filter((b) => ["pending", "unreachable"].includes(b.confirmation_status))
    .map((b) => ({ ...toItem(b, contacts), missed: b.confirmation_status === "unreachable" }));

  async function answer(bookingId: string, outcome: "confirmed" | "no_answer") {
    setBusy(true);
    try {
      await recordConfirmationCall({ data: { bookingId, outcome } });
      sendSoon();
      toast.success(t("saved"));
    } catch {
      toast.error(t("error"));
    } finally {
      setBusy(false);
      void queryClient.invalidateQueries({ queryKey: ["admin-bookings"] });
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Tabs
        value={when}
        onChange={setWhen}
        options={[
          { value: "today", label: t("today") },
          { value: "later", label: t("calls_later") },
        ]}
      />
      {rows.length === 0 ? (
        <ListState
          query={{
            isLoading: businesses.isLoading || bookings.isLoading,
            isError: businesses.isError || bookings.isError,
            refetch: () => (businesses.isError ? businesses.refetch() : bookings.refetch()),
          }}
          empty={t("calls_empty")}
          prop="calls"
        />
      ) : (
        <ul className="space-y-3">
          {rows.map((x) => {
            const call = telHref(x.phone);
            return (
              <li key={x.id} className="rounded-3xl border bg-card p-4">
                <button
                  type="button"
                  onClick={() => setOpenId(x.id)}
                  className="block w-full text-start"
                >
                  <span className="block text-lg font-semibold">{x.client}</span>
                  <span className="block">
                    {show.shortDay(x.startsAt)} · {show.time(x.startsAt)} · {x.service}
                  </span>
                  <ClientTags tags={x.tags} paid={x.paid === "paid"} className="mt-1.5" />
                </button>
                {x.missed && (
                  <p className="mt-2 flex w-fit items-center gap-2 rounded-full bg-wait px-3 py-1 text-sm font-semibold text-wait-foreground">
                    <PhoneMissed className="size-4" /> {t("calls_missed")}
                  </p>
                )}
                {call && (
                  <Button size="lg" className="mt-3 w-full" asChild>
                    <a href={call}>
                      <Phone /> {t("call")}
                    </a>
                  </Button>
                )}
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <Button
                    variant="outline"
                    size="lg"
                    disabled={busy}
                    onClick={() => void answer(x.id, "confirmed")}
                  >
                    <Check /> {t("calls_yes")}
                  </Button>
                  <Button
                    variant="outline"
                    size="lg"
                    disabled={busy}
                    onClick={() => void answer(x.id, "no_answer")}
                  >
                    {t("calls_missed")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <BookingSheet
        item={rows.find((x) => x.id === openId) ?? null}
        onClose={() => setOpenId(null)}
      />
    </div>
  );
}
