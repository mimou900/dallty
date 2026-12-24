import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, ChevronRight, Loader, Plus } from "@/components/icons";

import { Choice, Problem } from "@/features/desk/components/form-parts";
import { JoinRequests } from "@/features/desk/components/join-requests";
import { acceptPlace, saveMyServices } from "@/features/desk/api/staff-access.functions";
import { money, useManagedBusinesses } from "@/features/desk/queries/businesses";
import { useMyJoinRequests, useMyPlaces } from "@/features/desk/queries/staff";
import {
  invalidateCatalogue,
  useManagedServices,
  useStaffServices,
} from "@/features/desk/queries/services";
import { ListSkeleton } from "@/components/shared/skeletons";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { FullPage } from "@/components/ui/full-page";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";

export const Route = createFileRoute("/_authenticated/admin/my-salons")({
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: MySalonsPage,
});

/** Every salon a professional works in, with what they do there and at what price. */
function MySalonsPage() {
  const { t } = useTranslation("desk");
  const { places: all, isLoading } = useMyPlaces();
  const places = useMemo(() => all.filter((p) => p.is_active), [all]);
  const ids = useMemo(() => places.map((p) => p.business_id), [places]);
  const requests = useMyJoinRequests();
  const services = useManagedServices(ids);
  const links = useStaffServices(ids);
  const salons = useManagedBusinesses().data ?? [];
  const [openId, setOpenId] = useState<string | null>(null);
  const queryClient = useQueryClient();
  const accept = useMutation({
    mutationFn: (staffId: string) => acceptPlace({ data: { staffId } }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["my-places"] }),
    onError: () => toast.error(t("error")),
  });

  if (isLoading || requests.isLoading || services.isLoading || links.isLoading)
    return <ListSkeleton />;
  if (services.isError || links.isError || requests.isError)
    return <p className="py-8 text-center text-lg">{t("load_error")}</p>;

  const offeredAt = (businessId: string) =>
    (services.data ?? []).filter((s) => s.business_id === businessId && s.is_active);
  const mineAt = (staffId: string) => (links.data ?? []).filter((l) => l.staff_id === staffId);
  const open = places.find((p) => p.id === openId) ?? null;
  const currencyOf = (businessId: string) => salons.find((s) => s.id === businessId)?.currency;
  // A salon that said no and later yes is among the salons, not here.
  const asked = (requests.data ?? []).filter((r) => !ids.includes(r.businessId));

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      {asked.length > 0 && <JoinRequests requests={asked} />}
      <ul className="space-y-3">
        {places.map((p) => {
          const offered = offeredAt(p.business_id);
          const mine = mineAt(p.id).flatMap((l) => {
            const service = offered.find((s) => s.id === l.service_id);
            return service
              ? [{ ...service, now: l.custom_price ?? service.discount_price ?? service.price }]
              : [];
          });
          return (
            <li key={p.id} className="space-y-2">
              {!p.invite_accepted_at && (
                <div className="space-y-3 rounded-3xl bg-secondary p-4">
                  <p className="text-lg">
                    <strong>{p.salon}</strong>
                    <br />
                    {t("place_confirm")}
                  </p>
                  <Button
                    size="lg"
                    className="w-full"
                    disabled={accept.isPending}
                    onClick={() => accept.mutate(p.id)}
                  >
                    {t("place_yes")}
                  </Button>
                </div>
              )}
              <button
                type="button"
                onClick={() => setOpenId(p.id)}
                className="press w-full rounded-3xl border bg-card p-4 text-start"
              >
                <span className="flex items-center gap-3">
                  <span className="min-w-0 flex-1 truncate text-h3">{p.salon}</span>
                  <ChevronRight className="size-5 shrink-0 rtl:rotate-180" />
                </span>
                <span className="mt-2 block space-y-1">
                  {mine.length ? (
                    mine.slice(0, 5).map((s) => (
                      <span key={s.id} className="flex justify-between gap-3">
                        <span className="min-w-0 truncate">{s.name}</span>
                        <span className="shrink-0 font-semibold">
                          {money(s.now, currencyOf(p.business_id))}
                        </span>
                      </span>
                    ))
                  ) : (
                    <span className="font-semibold text-destructive">{t("team_no_services")}</span>
                  )}
                  {mine.length > 5 && (
                    <span className="block text-muted-foreground">+{mine.length - 5}</span>
                  )}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <ActionBar aboveTabs>
        <Button variant="lime" size="lg" className="w-full" asChild>
          <Link to="/staff/signup">
            <Plus /> {t("join_another")}
          </Link>
        </Button>
      </ActionBar>
      <FullPage
        open={Boolean(open)}
        onOpenChange={(next) => !next && setOpenId(null)}
        title={open?.salon ?? ""}
      >
        {open && (
          <MyServices
            staffId={open.id}
            currency={currencyOf(open.business_id)}
            offered={offeredAt(open.business_id)}
            start={mineAt(open.id).map((l) => ({
              id: l.service_id,
              price: l.custom_price === null ? "" : String(Number(l.custom_price)),
            }))}
            onDone={() => setOpenId(null)}
          />
        )}
      </FullPage>
    </div>
  );
}

function MyServices({
  staffId,
  currency,
  offered,
  start,
  onDone,
}: {
  staffId: string;
  currency?: string;
  offered: { id: string; name: string; price: number; discount_price: number | null }[];
  start: { id: string; price: string }[];
  onDone: () => void;
}) {
  const { t } = useTranslation("desk");
  const queryClient = useQueryClient();
  // What is typed is kept when a service is tapped off and on again.
  const [prices, setPrices] = useState(() => new Map(start.map((s) => [s.id, s.price])));
  const [chosen, setChosen] = useState(() => start.map((s) => s.id));
  const [problem, setProblem] = useState<NamespaceKeyMap["desk"] | null>(null);
  const known = offered.filter((s) => chosen.includes(s.id));

  const save = useMutation({
    mutationFn: () =>
      saveMyServices({
        data: {
          staffId,
          services: chosen.map((serviceId) => ({
            serviceId,
            price: Number(prices.get(serviceId)) || null,
          })),
        },
      }),
    onSuccess: async () => {
      await invalidateCatalogue(queryClient);
      toast.success(t("saved"));
      onDone();
    },
    onError: () => setProblem("error"),
  });

  return (
    <form
      noValidate
      className="flex flex-1 flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        setProblem(chosen.length ? null : "need_service");
        if (chosen.length) save.mutate();
      }}
    >
      <p className="text-lg">{t("mine_help")}</p>
      {offered.length === 0 && <p className="text-lg">{t("no_services_pro")}</p>}
      <ul className="space-y-2">
        {offered.map((s) => {
          const on = chosen.includes(s.id);
          return (
            <li key={s.id} className="flex items-stretch gap-2">
              <Choice
                on={on}
                className="min-w-0 flex-1"
                onClick={() =>
                  setChosen(on ? chosen.filter((id) => id !== s.id) : [...chosen, s.id])
                }
              >
                <span className="min-w-0 flex-1">{s.name}</span>
                {on && <Check className="size-5 shrink-0" />}
              </Choice>
              <input
                inputMode="numeric"
                aria-label={`${t("mine_price")}: ${s.name}`}
                maxLength={6}
                disabled={!on}
                placeholder={money(s.discount_price ?? s.price, currency)}
                value={on ? (prices.get(s.id) ?? "") : ""}
                onChange={(e) =>
                  setPrices(new Map(prices).set(s.id, e.target.value.replace(/\D/g, "")))
                }
                className="field h-auto min-h-13 w-34 shrink-0 disabled:opacity-60"
              />
            </li>
          );
        })}
      </ul>
      <ActionBar>
        <Problem message={problem} />
        <Button
          type="submit"
          variant="lime"
          size="lg"
          className="w-full"
          disabled={save.isPending || !offered.length || (chosen.length > 0 && !known.length)}
        >
          {save.isPending && <Loader className="animate-spin" />}
          {t("save")}
        </Button>
      </ActionBar>
    </form>
  );
}
