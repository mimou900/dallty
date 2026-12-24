import { VerifiedBadge } from "@/components/shared/verified-badge";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronRight, Eye, Loader, Share } from "@/components/icons";
import { toast } from "sonner";

import { ListState } from "@/features/desk/components/form-parts";
import { PropImage, type PropName } from "@/components/shared/prop-image";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useActiveBusiness } from "@/features/desk/queries/businesses";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import {
  READINESS_CHECKS,
  type Readiness,
  type ReadinessKey,
} from "@/features/platform/api/marketplace.functions";
import { reportSalonSent } from "@/features/business/api/business.functions";
import { shareLink } from "@/features/platform/share-link";

export const Route = createFileRoute("/_authenticated/admin/marketplace")({
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: MyPage,
});

type DeskKey = NamespaceKeyMap["desk"];

const STATUS: Record<string, { title: DeskKey; prop: PropName }> = {
  draft: { title: "page_draft", prop: "shop" },
  pending_review: { title: "page_waiting", prop: "waiting" },
  approved: { title: "page_online", prop: "opening" },
  rejected: { title: "page_refused", prop: "error" },
  hidden: { title: "page_hidden", prop: "shop-closed" },
};

/** Where each missing thing is fixed. */
const FIX: Record<
  ReadinessKey,
  {
    label: DeskKey;
    to: "/admin/settings" | "/admin/services" | "/admin/staff" | "/admin/availability";
    tab?: "salon" | "photos" | "place" | "hours";
  }
> = {
  profile_complete: { label: "page_fix_details", to: "/admin/settings", tab: "salon" },
  logo_uploaded: { label: "page_fix_logo", to: "/admin/settings", tab: "photos" },
  location_set: { label: "page_fix_place", to: "/admin/settings", tab: "place" },
  hours_set: { label: "set_hours", to: "/admin/settings", tab: "hours" },
  has_service: { label: "setup_services", to: "/admin/services" },
  has_specialist: { label: "setup_team", to: "/admin/staff" },
  service_assigned: { label: "setup_links", to: "/admin/staff" },
  working_hours_set: { label: "setup_hours", to: "/admin/availability" },
  future_availability: { label: "page_fix_free", to: "/admin/availability" },
};

/** Is my salon online, what is missing, and the link to send to clients. */
function MyPage() {
  const { t } = useTranslation("desk");
  const queryClient = useQueryClient();
  const { business, isLoading, businesses } = useActiveBusiness();
  const id = business?.id;

  const page = useQuery({
    queryKey: ["business-marketplace-status", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("businesses")
        .select("slug, name, marketplace_status, marketplace_note, is_verified")
        .eq("id", id!)
        .single();
      if (error) throw error;
      return data;
    },
  });
  const status = page.data?.marketplace_status ?? "draft";
  const mustSend = status === "draft" || status === "rejected";
  const ready = useQuery({
    queryKey: ["business-readiness", id],
    enabled: Boolean(id) && mustSend,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_marketplace_readiness", { _salon_id: id! });
      if (error) throw error;
      return (data?.[0] ?? null) as Readiness | null;
    },
  });

  const send = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("submit_business_for_review", { _salon_id: id! });
      if (error) throw error;
      if (!data?.[0]?.ok) throw new Error(data?.[0]?.reason ?? "");
      await reportSalonSent({ data: { businessId: id! } }).catch(() => undefined);
    },
    onSuccess: () => toast.success(t("sent")),
    onError: () => toast.error(t("error")),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["business-marketplace-status"] });
      void queryClient.invalidateQueries({ queryKey: ["business-readiness"] });
      void queryClient.invalidateQueries({ queryKey: ["owned-business-status"] });
    },
  });

  if (!page.data)
    return (
      <ListState
        query={{
          isLoading: isLoading || page.isLoading,
          isError: page.isError || !businesses.length,
          refetch: page.refetch,
        }}
        empty=""
      />
    );

  const { title, prop } = STATUS[status] ?? STATUS.draft;
  const missing = ready.data ? READINESS_CHECKS.filter((c) => !ready.data?.[c.key]) : [];
  const { slug, name, marketplace_note: note, is_verified: verified } = page.data;

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <section className="flex flex-col items-center rounded-3xl bg-pink-soft p-5 text-center">
        <PropImage name={prop} className="size-40" />
        <h2 className="mt-2 text-balance text-h2">{t(title)}</h2>
        {status !== "approved" && status !== "hidden" && (
          <p className="mt-2 text-pretty text-lg">
            {t(status === "pending_review" ? "page_waiting_sub" : "page_draft_sub")}
          </p>
        )}
        {note && status !== "approved" && <p className="mt-2 text-lg">{note}</p>}
        {verified && (
          <p className="mt-2 flex items-center gap-2 text-lg font-semibold">
            <VerifiedBadge className="size-6" /> {t("page_verified")}
          </p>
        )}
      </section>

      {status === "approved" && (
        <div className="space-y-2">
          <Button
            variant="lime"
            size="lg"
            className="w-full"
            onClick={() => void shareLink(`/business/${slug}`, name, t("team_copied"))}
          >
            <Share /> {t("page_share")}
          </Button>
          <Button variant="outline" size="lg" className="w-full" asChild>
            <Link to="/business/$businessSlug" params={{ businessSlug: slug }}>
              <Eye /> {t("page_see")}
            </Link>
          </Button>
        </div>
      )}

      {mustSend &&
        (ready.isLoading || ready.isError ? (
          <ListState query={ready} empty="" />
        ) : missing.length > 0 ? (
          <section>
            <h2 className="mb-3 text-h3">{t("page_missing")}</h2>
            <ul className="space-y-2">
              {missing.map((c) => {
                const fix = FIX[c.key];
                return (
                  <li key={c.key}>
                    <Link
                      to={fix.to}
                      search={fix.tab ? { tab: fix.tab } : {}}
                      className="press flex min-h-14 items-center justify-between gap-3 rounded-2xl border bg-card px-4 text-lg font-semibold"
                    >
                      {t(fix.label)}
                      <ChevronRight className="size-5 shrink-0 rtl:rotate-180" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ) : (
          <ActionBar aboveTabs>
            <Button
              variant="lime"
              size="lg"
              className="w-full"
              disabled={send.isPending}
              onClick={() => send.mutate()}
            >
              {send.isPending && <Loader className="animate-spin" />}
              {t("page_send")}
            </Button>
          </ActionBar>
        ))}
    </div>
  );
}
