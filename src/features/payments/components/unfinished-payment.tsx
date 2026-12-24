import { useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/use-auth";
import { catchUpPayments } from "@/features/payments/api/online-payment.functions";
import { useDateFormat } from "@/hooks/use-date-format";
import { useTranslation } from "@/lib/i18n/hooks";

/**
 * A payment that stopped half way: the phone died, the page was closed or the connection was lost.
 * One that did go through is written down now, one that did not can be finished from here.
 */
export function UnfinishedPayment() {
  const { t } = useTranslation("client");
  const { user } = useAuth();
  const formatDate = useDateFormat();
  const queryClient = useQueryClient();
  const { data } = useQuery({
    queryKey: ["unfinished-payment", user?.id],
    enabled: Boolean(user),
    queryFn: () => catchUpPayments(),
    staleTime: 60_000,
  });
  const paid = data?.paid;
  useEffect(() => {
    if (paid) void queryClient.invalidateQueries({ queryKey: ["my-bookings"] });
  }, [paid, queryClient]);

  const it = data?.unfinished;
  if (!it || Date.parse(it.until) < Date.now()) return null;
  return (
    <section className="mt-4 rounded-3xl bg-wait p-5 text-wait-foreground">
      <h2 className="text-h3">{t("unfinished_title")}</h2>
      <p className="mt-1">
        {t("unfinished_sub", { v1: it.salon, v2: formatDate(new Date(it.until), "HH:mm") })}
      </p>
      <Button asChild size="lg" className="mt-4 w-full">
        <Link to="/pay" search={{ booking: it.bookingId, back: true }}>
          {t("unfinished_go")}
        </Link>
      </Button>
    </section>
  );
}
