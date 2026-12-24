import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { addDays, startOfDay, subDays } from "date-fns";
import { Search } from "@/components/icons";

import { BookingSheet } from "@/features/desk/components/booking-sheet";
import { ClientTags } from "@/features/desk/components/client-tags";
import { useBookingItem } from "@/features/desk/use-booking-item";
import { ListState, SalonSelect, Tabs } from "@/features/desk/components/form-parts";
import { StatusPill, useBookingStatusLabel } from "@/features/booking/components/booking-status";
import { Button } from "@/components/ui/button";
import { useManagedBusinesses } from "@/features/desk/queries/businesses";
import { useBookingContacts, useManagedBookings } from "@/features/desk/queries/bookings";
import { dayKey, useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";

export const Route = createFileRoute("/_authenticated/admin/appointments")({
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: AppointmentsPage,
});

const VIEWS = ["coming", "pending", "completed", "no_show", "cancelled"] as const;
type View = (typeof VIEWS)[number];
const PAGE = 30;

/** Every booking, to find one again. The day itself is on Today. */
function AppointmentsPage() {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const statusLabel = useBookingStatusLabel(true);
  const businesses = useManagedBusinesses();
  const all = useMemo(() => businesses.data ?? [], [businesses.data]);
  const [salon, setSalon] = useState<string | null>(null);
  const current = salon ?? all[0]?.id ?? null;
  const ids = useMemo(() => (current ? [current] : []), [current]);
  const [view, setView] = useState<View>("coming");
  const [term, setTerm] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);

  const range = useMemo(() => {
    const today = startOfDay(new Date());
    return {
      today: +today,
      from: subDays(today, 60).toISOString(),
      to: addDays(today, 120).toISOString(),
    };
  }, []);
  const bookings = useManagedBookings(ids, range.from, range.to);
  const contacts = useBookingContacts(ids, range.from, range.to).data;
  const toItem = useBookingItem(ids);

  const items = (bookings.data ?? []).map((b) => toItem(b, contacts));
  const q = term.trim().toLowerCase();
  const digits = q.replace(/\D/g, "").replace(/^0/, "");
  // A name typed in the box is looked for everywhere, whatever the tab.
  const rows = q
    ? items
        .filter(
          (x) =>
            [x.client, x.service, x.staff ?? ""].some((v) => v.toLowerCase().includes(q)) ||
            (digits.length > 2 && (x.phone ?? "").includes(digits)),
        )
        .reverse()
    : view === "coming"
      ? items.filter((x) => x.status === "confirmed" && +new Date(x.startsAt) >= range.today)
      : items.filter((x) => x.status === view).reverse();

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <SalonSelect salons={all} value={current} onChange={setSalon} />
      <label className="field flex h-14 items-center gap-3 text-lg">
        <Search aria-hidden className="size-5 shrink-0" />
        <input
          type="search"
          value={term}
          onChange={(e) => {
            setTerm(e.target.value);
            setShown(PAGE);
          }}
          placeholder={t("search_client")}
          aria-label={t("search_client")}
          className="h-full min-w-0 flex-1 bg-transparent outline-none"
        />
      </label>
      {!q && (
        <Tabs
          value={view}
          onChange={(v) => {
            setView(v);
            setShown(PAGE);
          }}
          options={VIEWS.map((v) => ({
            value: v,
            label: v === "coming" ? t("pay_coming") : statusLabel(v),
          }))}
        />
      )}

      {rows.length === 0 ? (
        <ListState
          query={{
            isLoading: businesses.isLoading || bookings.isLoading,
            isError: businesses.isError || bookings.isError,
            refetch: () => (businesses.isError ? businesses.refetch() : bookings.refetch()),
          }}
          empty={t("empty")}
          prop={q ? "no-results" : "no-bookings"}
        />
      ) : (
        <ul className="space-y-3">
          {rows.slice(0, shown).map((x, i, list) => {
            const newDay =
              i === 0 || dayKey(new Date(list[i - 1].startsAt)) !== dayKey(new Date(x.startsAt));
            return (
              <li key={x.id}>
                {newDay && (
                  <h2 className="mb-2 mt-5 text-lg font-semibold first-letter:uppercase">
                    {show.day(x.startsAt)}
                  </h2>
                )}
                <button
                  type="button"
                  onClick={() => setOpenId(x.id)}
                  className="press flex w-full items-center gap-3 rounded-3xl border bg-card p-3 text-start"
                >
                  <span className="w-16 shrink-0 text-center text-xl font-semibold tabular-nums">
                    {show.time(x.startsAt)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-semibold">{x.client}</span>
                    <span className="block">
                      {[x.service, x.staff].filter(Boolean).join(" · ")}
                    </span>
                    <ClientTags tags={x.tags} paid={x.paid === "paid"} className="mt-1.5" />
                    {q && (
                      <span className="mt-2 block">
                        <StatusPill status={x.status} forStaff />
                      </span>
                    )}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {rows.length > shown && (
        <Button
          variant="outline"
          size="lg"
          className="w-full"
          onClick={() => setShown(shown + PAGE)}
        >
          {t("show_more")}
        </Button>
      )}
      <BookingSheet
        item={items.find((x) => x.id === openId) ?? null}
        onClose={() => setOpenId(null)}
      />
    </div>
  );
}
