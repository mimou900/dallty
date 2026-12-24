import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Plus, Tag } from "@/components/icons";

import { CouponForm } from "@/features/coupons/components/coupon-form";
import { listCoupons, type Coupon } from "@/features/coupons/api/coupons.functions";
import { SalonSelect } from "@/features/desk/components/form-parts";
import { useDeskDate } from "@/features/desk/desk-date";
import { money, useManagedBusinesses } from "@/features/desk/queries/businesses";
import { useMyPlaces } from "@/features/desk/queries/staff";
import { ListSkeleton } from "@/components/shared/skeletons";
import { PropImage } from "@/components/shared/prop-image";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { FullPage } from "@/components/ui/full-page";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/coupons")({
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: CouponsPage,
});

/** An owner's codes work for the whole salon, a professional's for their own appointments. */
function CouponsPage() {
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const queryClient = useQueryClient();
  const { isStaffOnly } = useMyPlaces();
  const businesses = useManagedBusinesses();
  const [salon, setSalon] = useState<string | null>(null);
  const business = businesses.data?.find((b) => b.id === salon) ?? businesses.data?.[0];
  const [open, setOpen] = useState<Coupon | "new" | null>(null);
  const coupons = useQuery({
    queryKey: ["admin-coupons", business?.id],
    enabled: Boolean(business),
    queryFn: () => listCoupons({ data: { businessId: business!.id } }),
  });

  if (businesses.isLoading || coupons.isLoading) return <ListSkeleton />;
  if (coupons.isError || businesses.isError)
    return <p className="py-8 text-center text-lg">{t("load_error")}</p>;
  if (!business || !coupons.data) return null;
  const { ready, coupons: list } = coupons.data;

  const state = (c: Coupon) =>
    c.endsAt && Date.parse(c.endsAt) <= Date.now()
      ? "cpn_over"
      : c.maxUses !== null && c.uses >= c.maxUses
        ? "cpn_used_up"
        : c.isActive
          ? "cpn_on"
          : "cpn_off";

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <SalonSelect salons={businesses.data!} value={business.id} onChange={setSalon} />
      <p className="text-lg">{t(isStaffOnly ? "cpn_help_pro" : "cpn_help")}</p>
      {!ready || list.length === 0 ? (
        <div className="flex flex-col items-center py-6 text-center">
          <PropImage name="price-list" className="size-44" />
          <p className="mt-2 text-h3">{t(ready ? "cpn_empty" : "cpn_soon")}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {list.map((c) => {
            const now = state(c);
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => setOpen(c)}
                  className="press flex w-full items-center gap-3 rounded-3xl border bg-card p-4 text-start"
                >
                  <Tag aria-hidden className="size-6 shrink-0" />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <bdi dir="ltr" className="text-h3">
                        {c.code}
                      </bdi>
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-sm font-semibold",
                          now === "cpn_on" ? "bg-lime text-lime-foreground" : "bg-secondary",
                        )}
                      >
                        {t(now)}
                      </span>
                    </span>
                    <span className="block font-semibold">
                      <bdi dir="ltr">
                        −{c.type === "percent" ? `${c.value}%` : money(c.value, business.currency)}
                      </bdi>
                      {!isStaffOnly && ` · ${c.staffName ?? t("cpn_whole")}`}
                    </span>
                    <span className="block text-muted-foreground">
                      {[
                        c.maxUses === null
                          ? t("cpn_uses", { v1: c.uses })
                          : t("cpn_uses_of", { v1: c.uses, v2: c.maxUses }),
                        c.endsAt && t("cpn_until", { v1: show.shortDay(c.endsAt) }),
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <ChevronRight className="size-5 shrink-0 rtl:rotate-180" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {ready && (
        <ActionBar aboveTabs>
          <Button variant="lime" size="lg" className="w-full" onClick={() => setOpen("new")}>
            <Plus /> {t("cpn_add")}
          </Button>
        </ActionBar>
      )}
      <FullPage
        open={Boolean(open)}
        onOpenChange={(next) => !next && setOpen(null)}
        title={open && open !== "new" ? open.code : t("cpn_add")}
      >
        {open && (
          <CouponForm
            businessId={business.id}
            coupon={open === "new" ? null : open}
            onDone={() => {
              setOpen(null);
              void queryClient.invalidateQueries({ queryKey: ["admin-coupons"] });
            }}
          />
        )}
      </FullPage>
    </div>
  );
}
