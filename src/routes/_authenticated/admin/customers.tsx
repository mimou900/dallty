import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Phone, Search } from "lucide-react";

import { PropImage } from "@/components/dallty/prop-image";
import { Avatar } from "@/components/dallty/tone";
import { ListSkeleton } from "@/components/dallty/skeletons";
import { useManagedBusinesses } from "@/lib/admin";
import { listBusinessCustomers } from "@/lib/business-crm.functions";
import { useDeskDate } from "@/lib/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { digitsOnly, formatPhoneDisplay, telHref } from "@/lib/phone";

export const Route = createFileRoute("/_authenticated/admin/customers")({
  head: () => ({ meta: [{ title: "Clients — Dallty Business" }] }),
  component: CustomersPage,
});

function CustomersPage() {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const businessesQuery = useManagedBusinesses();
  const businesses = businessesQuery.data ?? [];
  const [chosen, setChosen] = useState<string | null>(null);
  const businessId = chosen ?? businesses[0]?.id ?? null;
  const [term, setTerm] = useState("");

  const clients = useQuery({
    queryKey: ["business-customers", businessId],
    enabled: Boolean(businessId),
    queryFn: () => listBusinessCustomers({ data: { businessId: businessId! } }),
  });

  const rows = useMemo(() => {
    const q = term.trim().toLowerCase();
    // 0541… and +213541… are the same phone to the person searching.
    const digits = digitsOnly(q).replace(/^0+/, "");
    return (clients.data ?? [])
      .filter(
        (c) =>
          !q ||
          c.fullName.toLowerCase().includes(q) ||
          (digits.length > 2 && digitsOnly(c.phone).includes(digits)),
      )
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [clients.data, term]);

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {businesses.length > 1 && (
        <select
          aria-label={t("nav_page")}
          value={businessId ?? ""}
          onChange={(e) => setChosen(e.target.value)}
          className="field"
        >
          {businesses.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      )}

      <label className="field flex h-14 items-center gap-3">
        <Search className="size-5 shrink-0" />
        <input
          type="search"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
          placeholder={t("search_client")}
          aria-label={t("search_client")}
          className="h-full min-w-0 flex-1 bg-transparent text-lg outline-none"
        />
      </label>

      {clients.isError ? (
        <p className="py-8 text-center text-lg">{t("load_error")}</p>
      ) : businessesQuery.isLoading || clients.isLoading ? (
        <ListSkeleton />
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center py-6 text-center">
          <PropImage name={term ? "no-results" : "chair"} className="size-44" />
          <p className="mt-2 text-h3">{t("no_clients")}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((c) => {
            const call = telHref(c.phone);
            return (
              <li key={c.id} className="flex items-center gap-3 rounded-3xl border bg-card p-4">
                <Avatar name={c.fullName || t("client")} />
                <div className="min-w-0 flex-1">
                  <h2 className="truncate text-lg font-semibold">{c.fullName || t("client")}</h2>
                  {c.phone && (
                    <p>
                      <bdi dir="ltr">{formatPhoneDisplay(c.phone)}</bdi>
                    </p>
                  )}
                  <p className="text-muted-foreground">
                    {[
                      t("visits", { v1: c.bookings - c.cancelled }),
                      c.nextVisit
                        ? t("next_visit", { v1: show.shortDay(c.nextVisit) })
                        : c.lastVisit && t("last_visit", { v1: show.shortDay(c.lastVisit) }),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {c.allergies && (
                    <p className="font-semibold text-destructive">
                      {t("allergies", { v1: c.allergies })}
                    </p>
                  )}
                </div>
                {call && (
                  <a
                    href={call}
                    aria-label={`${t("call")} ${c.fullName}`}
                    className="press tone tone-green grid size-12 shrink-0 place-items-center rounded-full"
                  >
                    <Phone className="size-5" />
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
