import { useEffect, useRef, useState, type ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { Loader } from "@/components/icons";
import { PropImage, type PropName } from "@/components/shared/prop-image";
import { Button } from "@/components/ui/button";
import {
  paymentResult,
  startOnlinePayment,
} from "@/features/payments/api/online-payment.functions";
import { PaymentOptions, useCardPrice } from "@/features/payments/components/payment-options";
import type { PayWith } from "@/features/payments/pay-with";
import { isOnlineMethod, type OnlineMethod } from "@/features/payments/online-methods";
import { useAuth } from "@/features/auth/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

type PaySearch = { booking?: string; method?: OnlineMethod; bill?: string };

/**
 * Between Dallty and the page where the money is paid. `booking` and `method` go straight there,
 * `booking` alone asks how to pay, and `bill` is where the provider sends the client back.
 */
export const Route = createFileRoute("/pay")({
  validateSearch: (search: Record<string, unknown>): PaySearch => ({
    booking: typeof search.booking === "string" ? search.booking : undefined,
    method: isOnlineMethod(search.method) ? search.method : undefined,
    bill: typeof search.bill === "string" ? search.bill : undefined,
  }),
  head: () => ({ meta: [{ title: "Dallty" }, { name: "robots", content: "noindex" }] }),
  component: PayPage,
});

/** The provider can take a moment to say "paid" after sending the client back. */
const PATIENCE_MS = 7_000;

function PayPage() {
  const { bill, booking, method } = Route.useSearch();
  if (bill) return <Result key={bill} bill={bill} />;
  return <Pay booking={booking} method={method} />;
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
function ChooseAgain({ slug, main = false }: { slug?: string; main?: boolean }) {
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
  unpaid = false,
}: {
  booking?: string;
  method?: OnlineMethod;
  /** Back from the payment page without having paid. */
  unpaid?: boolean;
}) {
  const { t } = useTranslation("client");
  const { lang } = useLocale();
  const { user, loading } = useAuth();
  const queryClient = useQueryClient();
  const [payWith, setPayWith] = useState<PayWith | null>(method ?? null);

  const start = useMutation({
    mutationFn: async (chosen: OnlineMethod) =>
      startOnlinePayment({ data: { bookingId: booking!, method: chosen, lang } }),
    onSuccess: ({ url }) => {
      void queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
      // "Back" on the payment page then skips this one, which would only send them there again.
      if (url) window.location.replace(url);
    },
  });

  // Chosen while booking: straight to the payment page, once.
  const sent = useRef(false);
  useEffect(() => {
    if (!booking || !method || !user || sent.current) return;
    sent.current = true;
    start.mutate(method);
  }, [booking, method, user, start]);

  const details = useQuery({
    queryKey: ["pay-booking", booking],
    enabled: Boolean(user && booking),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("bookings")
        .select("status, total_price, payment_status, businesses(currency, slug)")
        .eq("id", booking!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });
  const currency = details.data?.businesses?.currency ?? "DZD";
  const kept = details.data?.status === "held";
  const gone =
    details.data?.status === "expired" ||
    (start.error instanceof Error && start.error.message.includes("HOLD_EXPIRED"));
  const partly = details.data?.payment_status === "partially_paid";
  // What is left after a first part is only known on the payment page.
  const owed = details.data && !partly ? Number(details.data.total_price) : null;
  const euros = useCardPrice(payWith === "card" ? owed : null, currency);

  if (details.data?.payment_status === "paid" || start.data?.url === null)
    return (
      <Screen
        prop="paid"
        title={t("pay_done")}
        sub={t(details.data?.status === "pending" ? "pay_wait_sub" : "pay_done_sub")}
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
  if (loading || start.isPending || start.data || (method && !start.isError))
    return <Screen title={t("pay_opening")} sub={t("pay_do_not_close")} />;

  if (gone)
    return (
      <Screen prop="calendar" title={t("pay_time_gone")} sub={t("pay_time_gone_sub")}>
        <ChooseAgain slug={details.data?.businesses?.slug} main />
      </Screen>
    );

  return (
    <Screen
      prop="purse"
      title={t(start.isError ? "pay_failed" : unpaid ? "pay_not_done" : "pay_title")}
      sub={[kept && t("pay_nothing_booked"), (start.isError || unpaid) && t("pay_not_done_sub")]
        .filter(Boolean)
        .join(" ")}
    >
      <PaymentOptions
        labelledBy="pay-heading"
        currency={currency}
        amount={owed}
        value={payWith}
        onChange={setPayWith}
      />
      <Button
        variant="lime"
        size="lg"
        className="mt-6 w-full"
        disabled={!booking || !isOnlineMethod(payWith)}
        onClick={() => isOnlineMethod(payWith) && start.mutate(payWith)}
      >
        {owed !== null
          ? t("pay_now", {
              v1: euros ? formatMoney(euros.total, "EUR", lang) : formatMoney(owed, currency, lang),
            })
          : t("pay_online")}
      </Button>
      {kept ? <ChooseAgain slug={details.data?.businesses?.slug} /> : <SeeBooking id={booking} />}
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
  return <Pay booking={result.data?.bookingId} unpaid />;
}
