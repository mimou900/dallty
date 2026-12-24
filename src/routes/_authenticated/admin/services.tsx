import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ChevronRight, EyeOff, Plus } from "@/components/icons";

import { SalonSelect } from "@/features/desk/components/form-parts";
import { ListingReadiness } from "@/features/desk/components/listing-readiness";
import {
  newService,
  ServiceForm,
  toText,
  type ServiceDraft,
} from "@/features/desk/components/service-form";
import { PropImage } from "@/components/shared/prop-image";
import { ServiceTile } from "@/components/shared/tiles";
import { ListSkeleton } from "@/components/shared/skeletons";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { FullPage } from "@/components/ui/full-page";
import { money, useActiveCurrency, useManagedBusinesses } from "@/features/desk/queries/businesses";
import { useManagedStaff } from "@/features/desk/queries/staff";
import { useManagedServices, useStaffServices } from "@/features/desk/queries/services";
import { serviceTypes } from "@/features/desk/service-names";
import { useTranslation } from "@/lib/i18n/hooks";

export const Route = createFileRoute("/_authenticated/admin/services")({
  head: () => ({ meta: [{ title: "Services — Dallty Business" }] }),
  component: ServicesPage,
});

function ServicesPage() {
  const { t } = useTranslation("desk");
  const currency = useActiveCurrency();
  const businessesQuery = useManagedBusinesses();
  const businesses = businessesQuery.data ?? [];
  const [chosen, setChosen] = useState<string | null>(null);
  const business = businesses.find((b) => b.id === chosen) ?? businesses[0] ?? null;
  const businessId = business?.id ?? null;
  const ids = useMemo(() => (businessId ? [businessId] : []), [businessId]);

  const services = useManagedServices(ids);
  const team = useManagedStaff(ids);
  const links = useStaffServices(ids);
  const [draft, setDraft] = useState<ServiceDraft | null>(null);

  const people = (team.data ?? []).filter((s) => s.is_active);
  const rows = services.data ?? [];
  const activeIds = new Set(rows.filter((s) => s.is_active).map((s) => s.id));
  const doersOf = (serviceId: string) =>
    (links.data ?? []).filter(
      (l) => l.service_id === serviceId && people.some((p) => p.id === l.staff_id),
    );

  const openNew = () =>
    setDraft(
      newService(
        serviceTypes(business!, rows)[0],
        people.map((p) => p.id),
      ),
    );

  const openEdit = (s: (typeof rows)[number]) =>
    setDraft({
      id: s.id,
      isNew: false,
      image: s.image_url ?? null,
      processing: s.processing_minutes ?? 0,
      tag: s.tag ?? "Standard",
      name: s.name,
      price: String(Number(s.price)),
      minutes: String(s.duration_minutes),
      category: s.category,
      staffIds: (links.data ?? []).filter((l) => l.service_id === s.id).map((l) => l.staff_id),
      promo: toText(Number(s.discount_price)),
      deposit: toText(Number(s.deposit)),
      pause: toText(s.cleanup_minutes),
      description: s.description ?? "",
      visible: s.is_active,
    });

  if (businessesQuery.isLoading || services.isLoading || team.isLoading || links.isLoading)
    return <ListSkeleton />;
  if (services.isError || team.isError || links.isError)
    return <p className="py-8 text-center text-lg">{t("load_error")}</p>;
  if (!businessId) return null;

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <SalonSelect salons={businesses} value={businessId} onChange={setChosen} />

      {rows.length > 0 && (
        <ListingReadiness
          activeServices={activeIds.size}
          activeStaff={people.length}
          linkedPairs={
            (links.data ?? []).filter(
              (l) => activeIds.has(l.service_id) && people.some((p) => p.id === l.staff_id),
            ).length
          }
        />
      )}

      {rows.length === 0 ? (
        <div className="flex flex-col items-center py-6 text-center">
          <PropImage name="price-list" className="size-44" />
          <p className="mt-2 text-h3">{t("svc_empty")}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {rows.map((s) => (
            <li key={s.id}>
              <button
                type="button"
                onClick={() => openEdit(s)}
                className="press flex w-full items-center gap-3 rounded-3xl border bg-card p-3 text-start"
              >
                {s.image_url ? (
                  <img src={s.image_url} alt="" className="size-16 rounded-2xl object-cover" />
                ) : (
                  <ServiceTile category={s.category} className="size-16" />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-lg font-semibold">{s.name}</span>
                  <span className="block text-muted-foreground">
                    {t("minutes", { v1: s.duration_minutes })} ·{" "}
                    {money(s.discount_price ?? s.price, currency)}
                  </span>
                  {!s.is_active ? (
                    <span className="flex items-center gap-1.5 font-semibold">
                      <EyeOff className="size-4" />
                      {t("svc_hidden")}
                    </span>
                  ) : (
                    people.length > 0 &&
                    doersOf(s.id).length === 0 && (
                      <span className="block font-semibold text-destructive">
                        {t("svc_nobody")}
                      </span>
                    )
                  )}
                </span>
                <ChevronRight className="size-5 shrink-0 rtl:rotate-180" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <ActionBar aboveTabs>
        <Button variant="lime" size="lg" className="w-full" onClick={openNew}>
          <Plus />
          {t("svc_add")}
        </Button>
      </ActionBar>

      <FullPage
        open={Boolean(draft)}
        onOpenChange={(open) => !open && setDraft(null)}
        title={t(!draft || draft.isNew ? "svc_add" : "svc_edit")}
      >
        {draft && (
          <ServiceForm
            start={draft}
            salon={business}
            existing={rows}
            people={people}
            currency={currency}
            onDone={() => setDraft(null)}
          />
        )}
      </FullPage>
    </div>
  );
}
