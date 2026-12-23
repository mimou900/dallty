import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { addDays, endOfDay, startOfDay, subDays } from "date-fns";
import { Check } from "@/components/icons";

import { BookingSheet } from "@/features/desk/components/booking-sheet";
import { useBookingItem, type BookingItem } from "@/features/desk/use-booking-item";
import { ListState, Tabs } from "@/features/desk/components/form-parts";
import { PaymentForm } from "@/features/desk/components/payment-form";
import { Avatar } from "@/components/shared/tiles";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { money, useActiveCurrency, useManagedBusinesses } from "@/features/desk/queries/businesses";
import { useBookingContacts, useManagedBookings } from "@/features/desk/queries/bookings";
import { useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";

export const Route = createFileRoute("/_authenticated/admin/payments")({
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: PaymentsPage,
});

type View = "due" | "coming" | "paid";
const PAGE = 30;

/** Who still has to pay, and one button to say they did. */
function PaymentsPage() {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const currency = useActiveCurrency();
  const businesses = useManagedBusinesses();
  const ids = useMemo(() => (businesses.data ?? []).map((b) => b.id), [businesses.data]);
  const [view, setView] = useState<View>("due");
  const [payingId, setPayingId] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);

  const range = useMemo(() => {
    const today = startOfDay(new Date());
    return {
      from: subDays(today, 60).toISOString(),
      to: addDays(today, 60).toISOString(),
      tonight: +endOfDay(today),
    };
  }, []);
  const bookings = useManagedBookings(ids, range.from, range.to);
  const contacts = useBookingContacts(ids, range.from, range.to).data;
  const toItem = useBookingItem(ids);

  const items = (bookings.data ?? [])
    .filter((b) => ["confirmed", "completed"].includes(b.status) && b.payment_status !== "refunded")
    .map((b) => toItem(b, contacts));
  const isPaid = (x: BookingItem) => x.paid === "paid";
  const past = (x: BookingItem) => +new Date(x.startsAt) <= range.tonight;
  const lists: Record<View, BookingItem[]> = {
    due: items.filter((x) => !isPaid(x) && past(x)).reverse(),
    coming: items.filter((x) => !isPaid(x) && !past(x)),
    paid: items.filter(isPaid).reverse(),
  };
  const rows = lists[view];
  const find = (id: string | null) => items.find((x) => x.id === id) ?? null;
  const paying = find(payingId);

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Tabs
        value={view}
        onChange={(v) => {
          setView(v);
          setShown(PAGE);
        }}
        options={[
          { value: "due", label: `${t("pay_due")} · ${lists.due.length}` },
          { value: "coming", label: t("pay_coming") },
          { value: "paid", label: t("pay_paid") },
        ]}
      />
      {rows.length === 0 ? (
        <ListState
          query={{
            isLoading: businesses.isLoading || bookings.isLoading,
            isError: businesses.isError || bookings.isError,
            refetch: () => (businesses.isError ? businesses.refetch() : bookings.refetch()),
          }}
          empty={t(view === "due" ? "pay_none_due" : "empty")}
          prop={view === "due" ? "paid" : "purse"}
        />
      ) : (
        <ul className="space-y-3">
          {rows.slice(0, shown).map((x) => (
            <li key={x.id} className="rounded-3xl border bg-card p-4">
              <button
                type="button"
                onClick={() => setOpenId(x.id)}
                className="flex w-full items-start gap-3 text-start"
              >
                <Avatar name={x.client} />
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold">{x.client}</span>
                  <span className="block">{x.service}</span>
                  <span className="block text-muted-foreground">
                    {show.shortDay(x.startsAt)} · {show.time(x.startsAt)}
                  </span>
                </span>
                <span className="shrink-0 text-lg font-semibold">{money(x.price, currency)}</span>
              </button>
              {isPaid(x) ? (
                <p className="mt-2 flex items-center gap-2 font-semibold text-primary">
                  <Check className="size-5" /> {t("pay_paid")}
                </p>
              ) : (
                <>
                  {["deposit_paid", "partially_paid"].includes(x.paid) && (
                    <p className="mt-2 w-fit rounded-full bg-wait px-3 py-1 text-sm font-semibold text-wait-foreground">
                      {t("pay_partly")}
                    </p>
                  )}
                  <Button
                    variant={view === "due" ? "secondary" : "outline"}
                    size="lg"
                    className="mt-3 w-full"
                    onClick={() => setPayingId(x.id)}
                  >
                    {t(view === "due" ? "pay_got" : "pay_deposit")}
                  </Button>
                </>
              )}
            </li>
          ))}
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

      <ResponsiveSheet
        open={Boolean(paying)}
        onOpenChange={(open) => !open && setPayingId(null)}
        title={paying?.client ?? ""}
      >
        {paying && (
          <div className="pb-4">
            <PaymentForm key={paying.id} item={paying} onDone={() => setPayingId(null)} />
          </div>
        )}
      </ResponsiveSheet>
      <BookingSheet item={find(openId)} onClose={() => setOpenId(null)} />
    </div>
  );
}
