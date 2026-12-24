import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";

import { CalendarPlus, Phone } from "@/components/icons";
import { ListSkeleton } from "@/components/shared/skeletons";
import { Avatar } from "@/components/shared/tiles";
import { Button } from "@/components/ui/button";
import { FullPage } from "@/components/ui/full-page";
import { StatusPill } from "@/features/booking/components/booking-status";
import { clientTags } from "@/features/desk/client-book";
import { useAddBooking } from "@/features/desk/components/add-booking";
import { ClientTags } from "@/features/desk/components/client-tags";
import { useDeskDate } from "@/features/desk/desk-date";
import { money, useActiveCurrency } from "@/features/desk/queries/businesses";
import { clientVisitsQuery, type SalonClient } from "@/features/desk/queries/clients";
import { useManagedServices } from "@/features/desk/queries/services";
import { useTranslation } from "@/lib/i18n/hooks";
import { formatPhoneDisplay, telHref } from "@/lib/phone";
import { cn } from "@/lib/utils";

/** One client, opened: how often they come, what they like, and every appointment. */
export function ClientPage({
  client,
  businessId,
  onClose,
}: {
  client: SalonClient | null;
  businessId: string | null;
  onClose: () => void;
}) {
  const { t } = useTranslation("desk");
  return (
    <FullPage
      open={Boolean(client)}
      onOpenChange={(open) => !open && onClose()}
      title={t("client_title")}
    >
      {client && <Overview client={client} businessId={businessId} />}
    </FullPage>
  );
}

function Stat({ label, children, bad }: { label: string; children: ReactNode; bad?: boolean }) {
  return (
    <div className="flex flex-col justify-between gap-1 rounded-3xl bg-secondary p-4">
      <dt className="text-base leading-snug text-muted-foreground">{label}</dt>
      <dd className={cn("text-xl font-bold leading-tight", bad && "text-destructive")}>
        {children}
      </dd>
    </div>
  );
}

function Overview({ client: c, businessId }: { client: SalonClient; businessId: string | null }) {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const currency = useActiveCurrency();
  const add = useAddBooking();
  const visits = useQuery(clientVisitsQuery(businessId, c));
  const services = useManagedServices(businessId ? [businessId] : []).data;
  const call = telHref(c.phone);
  const name = c.fullName || t("client");

  return (
    <div className="space-y-6 pb-8">
      <div className="flex items-center gap-4">
        <Avatar name={name} className="size-16 text-2xl" />
        <div className="min-w-0">
          <h2 className="text-h2">{name}</h2>
          {c.phone && (
            <p className="text-lg">
              <bdi dir="ltr">{formatPhoneDisplay(c.phone)}</bdi>
            </p>
          )}
          <ClientTags tags={clientTags(c)} className="mt-1.5" />
        </div>
      </div>

      <div className={cn("grid gap-3", call && "grid-cols-2")}>
        {call && (
          <Button asChild variant="outline" size="lg">
            <a href={call}>
              <Phone /> {t("call")}
            </a>
          </Button>
        )}
        <Button
          variant="lime"
          size="lg"
          onClick={() =>
            add({
              businessId: businessId ?? undefined,
              client: { id: c.isGuest ? null : c.id, name: c.fullName, phone: c.phone },
            })
          }
        >
          <CalendarPlus /> {t("client_book")}
        </Button>
      </div>

      {c.allergies && (
        <p className="rounded-2xl bg-destructive/12 p-4 text-lg font-semibold text-destructive">
          {t("allergies", { v1: c.allergies })}
        </p>
      )}

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Stat label={t("client_visits")}>{c.visits}</Stat>
        <Stat label={t("client_spent")}>{money(c.spent, currency)}</Stat>
        <Stat label={t("client_last")}>{c.lastVisit ? show.shortDay(c.lastVisit) : "–"}</Stat>
        <Stat label={t("client_next")}>{c.nextVisit ? show.shortDay(c.nextVisit) : "–"}</Stat>
        <Stat label={t("client_cancelled")} bad={c.cancelled >= 3}>
          {c.cancelled}
        </Stat>
        <Stat label={t("client_absent")} bad={c.noShows > 0}>
          {c.noShows}
        </Stat>
      </dl>

      {(c.favouriteService || c.usualStaff || c.firstVisit) && (
        <ul className="divide-y rounded-3xl border bg-card px-4 text-lg">
          {(
            [
              [t("client_favourite"), c.favouriteService],
              [t("client_usual"), c.usualStaff],
              [t("client_since"), c.firstVisit && show.month(new Date(c.firstVisit))],
            ] as const
          ).map(
            ([label, value]) =>
              value && (
                <li key={label} className="flex min-h-14 items-center justify-between gap-4 py-2">
                  <span className="text-muted-foreground">{label}</span>
                  <span className="text-end font-semibold">{value}</span>
                </li>
              ),
          )}
        </ul>
      )}

      <section>
        <h3 className="mb-3 text-h3">{t("client_history")}</h3>
        {visits.isError ? (
          <p>{t("load_error")}</p>
        ) : !visits.data ? (
          <ListSkeleton />
        ) : (
          <ul className="space-y-2">
            {visits.data.map((v) => (
              <li key={v.id} className="flex items-center gap-3 rounded-2xl border bg-card p-4">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">
                    {show.shortDay(v.starts_at)} · {show.time(v.starts_at)}
                  </span>
                  <span className="block text-muted-foreground">
                    {[
                      services?.find((s) => s.id === v.service_id)?.name,
                      money(Number(v.total_price ?? 0), currency),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </span>
                <StatusPill status={v.status} forStaff />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
