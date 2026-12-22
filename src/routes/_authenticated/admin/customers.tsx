import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ChevronRight, MessageSquare, Phone, Search } from "lucide-react";

import { EmptyState } from "@/components/dallty/empty-state";
import { useDeskActions } from "@/components/desk/desk-provider";
import { DeskHeader, Initials, ListLoading, LoadFailed } from "@/components/desk/desk-ui";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { useDateFormat } from "@/hooks/use-date-format";
import { listBusinessCustomers } from "@/lib/business-crm.functions";
import { useDesk } from "@/lib/desk";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { formatPhoneDisplay, telHref } from "@/lib/phone";

export const Route = createFileRoute("/_authenticated/admin/customers")({
  head: () => ({ meta: [{ title: "Clients — Dallty" }] }),
  component: ClientsPage,
});

type Client = Awaited<ReturnType<typeof listBusinessCustomers>>[number];

function ClientsPage() {
  const { t } = useTranslation("desk");
  const { lang } = useLocale();
  const { business, isLoading } = useDesk();
  const fetchClients = useServerFn(listBusinessCustomers);
  const [term, setTerm] = useState("");
  const [opened, setOpened] = useState<Client | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const query = useQuery({
    queryKey: ["business-customers", business?.id],
    enabled: Boolean(business),
    queryFn: () => fetchClients({ data: { businessId: business!.id } }),
  });

  const rows = useMemo(() => {
    const q = term.trim().toLowerCase();
    const digits = q.replace(/\D/g, "").replace(/^0/, "");
    return (query.data ?? [])
      .filter(
        (c) =>
          !q ||
          c.fullName.toLowerCase().includes(q) ||
          (digits.length > 2 && c.phone.includes(digits)),
      )
      .sort((a, b) => a.fullName.localeCompare(b.fullName, lang));
  }, [query.data, term, lang]);

  return (
    <>
      <DeskHeader
        title={t("nav_clients")}
        subtitle={query.data?.length ? t("clients_count", { n: query.data.length }) : undefined}
      />
      <label className="field mb-5 flex max-w-xl items-center gap-2">
        <Search aria-hidden className="size-5 shrink-0 text-muted-foreground" />
        <input
          type="search"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder={t("clients_search")}
          aria-label={t("clients_search")}
          className="min-w-0 flex-1 bg-transparent outline-none"
        />
      </label>

      {query.isError ? (
        <LoadFailed onRetry={() => void query.refetch()} />
      ) : isLoading || query.isPending ? (
        <ListLoading />
      ) : !rows.length ? (
        <EmptyState
          prop={term ? "no-results" : "chair"}
          title={term ? t("nothing_found") : t("no_clients")}
          subtitle={term ? undefined : t("no_clients_help")}
        />
      ) : (
        <ul className="max-w-3xl divide-y overflow-hidden rounded-3xl border bg-card">
          {rows.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => (setOpened(c), setSheetOpen(true))}
                className="flex w-full items-center gap-3 p-4 text-start hover:bg-secondary/60"
              >
                <Initials name={c.fullName} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{c.fullName || t("client")}</span>
                  <span className="block truncate text-muted-foreground">
                    {c.phone ? (
                      <bdi dir="ltr">{formatPhoneDisplay(c.phone)}</bdi>
                    ) : (
                      visits(t, c.bookings)
                    )}
                  </span>
                </span>
                <ChevronRight
                  aria-hidden
                  className="size-4 shrink-0 text-muted-foreground rtl:rotate-180"
                />
              </button>
            </li>
          ))}
        </ul>
      )}

      {opened && (
        <ClientSheet key={opened.id} client={opened} open={sheetOpen} onOpenChange={setSheetOpen} />
      )}
    </>
  );
}

const visits = (t: ReturnType<typeof useTranslation<"desk">>["t"], n: number) =>
  n === 1 ? t("count_one") : t("count", { n });

function ClientSheet({
  client: c,
  open,
  onOpenChange,
}: {
  client: Client;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation("desk");
  const fd = useDateFormat();
  const { money, canSeeIncome } = useDesk();
  const { add } = useDeskActions();
  const tel = telHref(c.phone);
  const notes = [c.allergies && t("allergies", { what: c.allergies }), c.notes].filter(Boolean);
  const facts: [string, string | null][] = [
    [t("next_visit"), c.nextVisit && fd(new Date(c.nextVisit), "EEE d MMM, HH:mm")],
    [t("last_visit"), c.lastVisit && fd(new Date(c.lastVisit), "d MMM yyyy")],
    [t("appointments_total"), String(c.bookings)],
    [t("usual_service"), c.favouriteService],
    [t("spent"), canSeeIncome ? money(c.totalSpent) : null],
    [t("birthday"), c.birthday && fd(new Date(c.birthday), "d MMMM")],
  ];
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={c.fullName || t("client")}
      footer={
        <Button
          variant="lime"
          size="lg"
          className="w-full"
          onClick={() => {
            onOpenChange(false);
            add({
              client: { id: c.isGuest ? null : c.id, name: c.fullName, phone: c.phone || null },
            });
          }}
        >
          {t("add_appointment")}
        </Button>
      }
    >
      <div className="space-y-5 pb-4">
        {tel && (
          <div>
            <bdi dir="ltr" className="text-muted-foreground">
              {formatPhoneDisplay(c.phone)}
            </bdi>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button asChild variant="secondary">
                <a href={tel}>
                  <Phone />
                  {t("call")}
                </a>
              </Button>
              <Button asChild variant="secondary">
                <a href={tel.replace(/^tel:/, "sms:")}>
                  <MessageSquare />
                  {t("message")}
                </a>
              </Button>
            </div>
          </div>
        )}
        {notes.length > 0 && (
          <div className="rounded-2xl bg-[#ffe08a] p-4 text-[#3d2c00]">
            {notes.map((n) => (
              <p key={n}>{n}</p>
            ))}
          </div>
        )}
        <dl className="divide-y rounded-2xl border px-4">
          {facts.map(
            ([label, value]) =>
              value && (
                <div key={label} className="flex justify-between gap-6 py-3">
                  <dt className="text-muted-foreground">{label}</dt>
                  <dd className="text-end font-medium">{value}</dd>
                </div>
              ),
          )}
        </dl>
      </div>
    </ResponsiveSheet>
  );
}
