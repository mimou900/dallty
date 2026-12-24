import { useEffect, useRef, useState, type ReactNode } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Loader } from "@/components/icons";
import { PropImage, type PropName } from "@/components/shared/prop-image";
import { Button } from "@/components/ui/button";
import {
  bookingPayment,
  payAtSalonInstead,
  paymentResult,
  startOnlinePayment,
} from "@/features/payments/api/online-payment.functions";
import { PaymentOptions, useCardPrice } from "@/features/payments/components/payment-options";
import { DepositNote } from "@/features/booking/components/deposit-note";
import type { PayWith } from "@/features/payments/pay-with";
import { isOnlineMethod, type OnlineMethod } from "@/features/payments/online-methods";
import { useAuth } from "@/features/auth/use-auth";
import { sendSoon } from "@/features/notifications/send-soon";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

type PaySearch = { booking?: string; method?: OnlineMethod; bill?: string; back?: boolean };

/**
 * Between Dallty and the page where the money is paid. `booking` and `method` go straight there,
 * `booking` alone asks how to pay, `back` says they were already on a payment page, and `bill` is where the provider sends the client back.
 */
export const Route = createFileRoute("/pay")({
  validateSearch: (search: Record<string, unknown>): PaySearch => ({
    booking: typeof search.booking === "string" ? search.booking : undefined,
    method: isOnlineMethod(search.method) ? search.method : undefined,
    bill: typeof search.bill === "string" ? search.bill : undefined,
    back: search.back === true || search.back === "true" ? true : undefined,
  }),
  head: () => ({ meta: [{ title: "Dallty" }, { name: "robots", content: "noindex" }] }),
  component: PayPage,
});

/** The provider can take a moment to say "paid" after sending the client back. */
const PATIENCE_MS = 5_000;

function PayPage() {
  const { bill, booking, method, back = false } = Route.useSearch();
  if (bill) return <Result key={bill} bill={bill} />;
  return <Pay booking={booking} method={method} back={back} />;
}

function Screen({
  prop,
  title,
  sub,
  children,
}: {
  prop?: PropName;
  title: string;
  sub?: string;
  children?: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-8">
      {prop ? (
        <PropImage name={prop} eager className="mx-auto size-48" />
      ) : (
        <Loader aria-hidden className="mx-auto size-10 animate-spin" />
      )}
      <div role="status" className="mt-4 text-center">
        <h1 id="pay-heading" className="text-h1">
          {title}
        </h1>
        {sub && <p className="mt-2 text-muted-foreground">{sub}</p>}
      </div>
      {children}
    </main>
  );
}

function SeeBooking({ id, main = false }: { id?: string; main?: boolean }) {
  const { t } = useTranslation("client");
  return (
    <Button
      asChild
      variant={main ? "lime" : "ghost"}
      size="lg"
      className={main ? "mt-6 w-full" : "mt-3 w-full"}
    >
      <Link to="/bookings" search={{ open: id }}>
        {t("pay_see_booking")}
      </Link>
    </Button>
  );
}

/** Nothing was booked, so there is no appointment to show: back to the salon. */
function ChooseAgain({ slug, main = false }: { slug?: string | null; main?: boolean }) {
  const { t } = useTranslation("client");
  if (!slug) return null;
  return (
    <Button
      asChild
      variant={main ? "lime" : "ghost"}
      size="lg"
      className={main ? "mt-6 w-full" : "mt-3 w-full"}
    >
      <Link to="/business/$businessSlug" params={{ businessSlug: slug }}>
        {t("pay_choose_again")}
      </Link>
    </Button>
  );
}

function Pay({
  booking,
  method,
  back,
}: {
  booking?: string;
  method?: OnlineMethod;
  back: boolean;
}) {
  const { t } = useTranslation("client");
  const { t: tb } = useTranslation("booking");
  const { lang } = useLocale();
  const { user, loading } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [payWith, setPayWith] = useState<PayWith | null>(method ?? null);

  const details = useQuery({
    queryKey: ["pay-booking", booking],
    enabled: Boolean(user && booking),
    queryFn: () => bookingPayment({ data: { bookingId: booking! } }),
    retry: 1,
  });

  const start = useMutation({
    mutationFn: async (chosen: OnlineMethod) =>
      startOnlinePayment({ data: { bookingId: booking!, method: chosen, lang } }),
    onSuccess: async ({ url }) => {
      void queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      if (!url) return void details.refetch();
      // "Back" on the payment page then lands on the choice, not on a page that sends them there
      // again.
      await navigate({ to: "/pay", search: { booking, back: true }, replace: true });
      window.location.assign(url);
    },
  });

  const atSalon = useMutation({
    mutationFn: () => payAtSalonInstead({ data: { bookingId: booking! } }),
    onSuccess: () => {
      sendSoon();
      void queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      void queryClient.invalidateQueries({ queryKey: ["unfinished-payment"] });
    },
  });

  // Chosen while booking: straight to the payment page, once.
  const sent = useRef(false);
  useEffect(() => {
    if (!booking || !method || back || !user || sent.current) return;
    sent.current = true;
    start.mutate(method);
  }, [booking, method, back, user, start]);

  // Phones keep the page as it was left: "opening" for ever, without this.
  const { reset } = start;
  const { refetch } = details;
  useEffect(() => {
    const shown = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      reset();
      void refetch();
    };
    window.addEventListener("pageshow", shown);
    return () => window.removeEventListener("pageshow", shown);
  }, [reset, refetch]);

  const it = details.data;
  const currency = it?.currency ?? "DZD";
  const kept = it?.status === "held";
  const problem = start.error ?? atSalon.error;
  const gone =
    it?.status === "expired" ||
    it?.status === "cancelled" ||
    Boolean(problem?.message.includes("HOLD_EXPIRED"));
  // What is left after a first part is only known on the payment page.
  const owed = it && !it.partly ? (it.deposit ? it.deposit.amount : it.total) : null;
  const euros = useCardPrice(payWith === "card" ? owed : null, currency);

  if (atSalon.data)
    return (
      <Screen
        prop={atSalon.data.status === "confirmed" ? "paid" : "calendar"}
        title={tb(
          atSalon.data.status === "confirmed" ? "done.confirmed_title" : "done.request_title",
        )}
        sub={t("pay_salon_sub")}
      >
        <SeeBooking id={booking} main />
      </Screen>
    );
  if (it?.paid || start.data?.url === null)
    return (
      <Screen
        prop="paid"
        title={t("pay_done")}
        sub={t(it?.status === "pending" ? "pay_wait_sub" : "pay_done_sub")}
      >
        <SeeBooking id={booking} main />
      </Screen>
    );
  // Their bank's app may have opened another browser: signing in is asked on the bookings page.
  if (!user && !loading)
    return (
      <Screen prop="purse" title={t("pay_not_done")} sub={t("pay_not_done_sub")}>
        <SeeBooking id={booking} main />
      </Screen>
    );
  if (start.isPending || start.data?.url || (method && !back && !start.isError))
    return <Screen title={t("pay_opening")} sub={t("pay_do_not_close")} />;
  if (loading || details.isLoading)
    return <Screen title={t("pay_checking")} sub={t("pay_do_not_close")} />;

  if (gone || it === null)
    return (
      <Screen prop="calendar" title={t("pay_time_gone")} sub={t("pay_time_gone_sub")}>
        <ChooseAgain slug={it?.slug} main />
      </Screen>
    );

  const offline = problem instanceof TypeError || details.isError;
  return (
    <Screen
      prop="purse"
      title={t(
        offline
          ? "pay_offline"
          : atSalon.isError
            ? "pay_salon_failed"
            : start.isError
              ? "pay_failed"
              : back
                ? "pay_not_done"
                : "pay_title",
      )}
      sub={[kept && t("pay_nothing_booked"), (problem || back) && t("pay_not_done_sub")]
        .filter(Boolean)
        .join(" ")}
    >
      {it?.deposit && <DepositNote rule={it.deposit} price={it.total} currency={currency} />}
      <PaymentOptions
        labelledBy="pay-heading"
        currency={currency}
        amount={owed}
        value={payWith}
        onChange={setPayWith}
        atSalon={kept && !it?.deposit}
      />
      <Button
        variant="lime"
        size="lg"
        className="mt-6 w-full"
        disabled={!booking || !payWith || atSalon.isPending}
        onClick={() => {
          if (payWith === "salon") atSalon.mutate();
          else if (payWith) start.mutate(payWith);
        }}
      >
        {atSalon.isPending && <Loader aria-hidden className="size-5 animate-spin" />}
        {payWith === "salon"
          ? t("pay_salon_confirm")
          : owed !== null
            ? t("pay_now", {
                v1: euros
                  ? formatMoney(euros.total, "EUR", lang)
                  : formatMoney(owed, currency, lang),
              })
            : t("pay_online")}
      </Button>
      {kept ? <ChooseAgain slug={it?.slug} /> : <SeeBooking id={booking} />}
    </Screen>
  );
}

function Result({ bill }: { bill: string }) {
  const { t } = useTranslation("client");
  const { lang } = useLocale();
  const queryClient = useQueryClient();
  const [waited, setWaited] = useState(false);
  const result = useQuery({
    queryKey: ["payment-result", bill],
    queryFn: () => paymentResult({ data: { bill } }),
    retry: 2,
    // Quick at first, then calmly in case the bank is slow.
    refetchInterval: ({ state }) =>
      state.data?.state === "open" ? (waited ? 15_000 : 2_000) : false,
  });
  useEffect(() => {
    const id = setTimeout(() => setWaited(true), PATIENCE_MS);
    return () => clearTimeout(id);
  }, []);
  const paid = result.data?.state === "paid";
  useEffect(() => {
    if (paid) void queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
  }, [paid, queryClient]);

  if (result.data && paid)
    return (
      <Screen
        prop="paid"
        title={t("pay_done")}
        sub={`${formatMoney(result.data.amount, result.data.currency, lang)}. ${t(result.data.cancelled ? "pay_cancelled_sub" : result.data.waiting ? "pay_wait_sub" : "pay_done_sub")}`}
      >
        <SeeBooking id={result.data.bookingId} main />
      </Screen>
    );
  if (result.isPending || (result.data?.state === "open" && !waited))
    return <Screen title={t("pay_checking")} sub={t("pay_do_not_close")} />;
  return <Pay booking={result.data?.bookingId} back />;
}
