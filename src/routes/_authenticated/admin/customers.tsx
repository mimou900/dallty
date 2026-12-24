import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Phone, Search } from "@/components/icons";

import { PropImage } from "@/components/shared/prop-image";
import { Avatar } from "@/components/shared/tiles";
import { ListSkeleton } from "@/components/shared/skeletons";
import { useManagedBusinesses } from "@/features/desk/queries/businesses";
import { Button } from "@/components/ui/button";
import { clientTags, type ClientTag } from "@/features/desk/client-book";
import { ClientPage } from "@/features/desk/components/client-page";
import { ClientTags } from "@/features/desk/components/client-tags";
import { salonClientsQuery, type SalonClient } from "@/features/desk/queries/clients";
import { useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { digitsOnly, telHref } from "@/lib/phone";
import { SalonSelect, Tabs } from "@/features/desk/components/form-parts";

export const Route = createFileRoute("/_authenticated/admin/customers")({
  head: () => ({ meta: [{ title: "Clients — Dallty Business" }] }),
  component: CustomersPage,
});

const PAGE = 40;
type Filter = "all" | "regular" | "new" | "care";
const FILTERS: Record<Exclude<Filter, "all">, ClientTag[]> = {
  regular: ["regular", "loyal"],
  new: ["new"],
  care: ["absent", "cancels"],
};

/** Who comes next is first, then who came last: that is who the salon looks for. */
function byDate(a: SalonClient, b: SalonClient) {
  if (a.nextVisit && b.nextVisit) return a.nextVisit < b.nextVisit ? -1 : 1;
  if (a.nextVisit || b.nextVisit) return a.nextVisit ? -1 : 1;
  return (a.lastVisit ?? "") > (b.lastVisit ?? "") ? -1 : 1;
}

function CustomersPage() {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const businessesQuery = useManagedBusinesses();
  const businesses = businessesQuery.data ?? [];
  const [chosen, setChosen] = useState<string | null>(null);
  const businessId = chosen ?? businesses[0]?.id ?? null;
  const [term, setTerm] = useState("");

  const [filter, setFilter] = useState<Filter>("all");
  const [shown, setShown] = useState(PAGE);
  const [openId, setOpenId] = useState<string | null>(null);
  const clients = useQuery(salonClientsQuery(businessId));

  const rows = useMemo(() => {
    const q = term.trim().toLowerCase();
    // 0541… and +213541… are the same phone to the person searching.
    const digits = digitsOnly(q).replace(/^0+/, "");
    return (clients.data ?? [])
      .filter(
        (c) =>
          // A name typed in the box is looked for everywhere, whatever the choice above.
          (!q &&
            (filter === "all" || FILTERS[filter].some((tag) => clientTags(c).includes(tag)))) ||
          (q &&
            (c.fullName.toLowerCase().includes(q) ||
              (digits.length > 2 && digitsOnly(c.phone).includes(digits)))),
      )
      .sort(byDate);
  }, [clients.data, term, filter]);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <SalonSelect salons={businesses} value={businessId} onChange={setChosen} />

      <label className="field flex h-14 items-center gap-3">
        <Search className="size-5 shrink-0" />
        <input
          type="search"
          value={term}
          onChange={(e) => {
            setTerm(e.target.value);
            setShown(PAGE);
          }}
          placeholder={t("search_client")}
          aria-label={t("search_client")}
          className="h-full min-w-0 flex-1 bg-transparent text-lg outline-none"
        />
      </label>

      {!term && (clients.data?.length ?? 0) > 5 && (
        <Tabs
          value={filter}
          onChange={(next) => {
            setFilter(next);
            setShown(PAGE);
          }}
          options={(["all", "regular", "new", "care"] as const).map((value) => ({
            value,
            label: t(`clients_${value}`),
          }))}
        />
      )}

      {clients.isError ? (
        <p className="py-8 text-center text-lg">{t("load_error")}</p>
      ) : businessesQuery.isLoading || clients.isLoading ? (
        <ListSkeleton />
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center py-6 text-center">
          <PropImage name={term ? "no-results" : "clients"} className="size-44" />
          <p className="mt-2 text-h3">{t("no_clients")}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.slice(0, shown).map((c) => {
            const call = telHref(c.phone);
            return (
              <li key={c.id} className="flex items-center gap-2 rounded-3xl border bg-card pe-3">
                <button
                  type="button"
                  onClick={() => setOpenId(c.id)}
                  className="press flex min-w-0 flex-1 items-center gap-3 p-4 pe-1 text-start"
                >
                  <Avatar name={c.fullName || t("client")} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-lg font-semibold">
                      {c.fullName || t("client")}
                    </span>
                    <span className="block text-muted-foreground">
                      {[
                        t("visits", { v1: c.visits }),
                        c.nextVisit
                          ? t("next_visit", { v1: show.shortDay(c.nextVisit) })
                          : c.lastVisit && t("last_visit", { v1: show.shortDay(c.lastVisit) }),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                    <ClientTags tags={clientTags(c)} className="mt-1.5" />
                  </span>
                </button>
                {call && (
                  <a
                    href={call}
                    aria-label={`${t("call")} ${c.fullName}`}
                    className="press grid size-12 shrink-0 place-items-center rounded-full bg-secondary"
                  >
                    <Phone className="size-5" />
                  </a>
                )}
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
      <ClientPage
        client={clients.data?.find((c) => c.id === openId) ?? null}
        businessId={businessId}
        onClose={() => setOpenId(null)}
      />
    </div>
  );
}
