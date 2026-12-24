import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader, Search } from "@/components/icons";

import { askToJoin } from "@/features/desk/api/staff-access.functions";
import { Choice, Choices, Problem, useRoles } from "@/features/desk/components/form-parts";
import { AccountGate } from "@/features/auth/components/account-gate";
import { PropImage } from "@/components/shared/prop-image";
import { SimplePage } from "@/components/shared/simple-page";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useTranslation } from "@/lib/i18n/hooks";

export const Route = createFileRoute("/staff/signup")({
  ssr: false,
  /** `salon` is set by the invitation link a salon shares. */
  validateSearch: (s: Record<string, unknown>): { salon?: string } => ({
    salon: typeof s.salon === "string" && /^[0-9a-f-]{36}$/i.test(s.salon) ? s.salon : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Join your salon — Dallty" },
      { name: "description", content: "See your appointments and your hours on Dallty." },
      { property: "og:title", content: "Join your salon — Dallty" },
      { property: "og:description", content: "See your appointments and your hours on Dallty." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: JoinPage,
});

const MY_SALONS = "/admin/my-salons";

function JoinPage() {
  const { salon } = Route.useSearch();
  const { t } = useTranslation("desk");
  return (
    <SimplePage prop="tools" business>
      <AccountGate
        title={t("join_phone")}
        next={salon ? `/staff/signup?salon=${salon}` : "/staff/signup"}
      >
        {(user) => <Join userId={user.id} invitedTo={salon} />}
      </AccountGate>
    </SimplePage>
  );
}

function Join({ userId, invitedTo }: { userId: string; invitedTo?: string }) {
  const { t } = useTranslation("desk");
  const roles = useRoles();
  const [picked, setPicked] = useState<string | null>(invitedTo ?? null);
  const [term, setTerm] = useState("");
  const [title, setTitle] = useState("Barber");

  const salons = useQuery({
    queryKey: ["joinable-businesses"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("businesses")
        .select("id, name, city, area")
        .eq("status", "approved")
        // Nobody could say yes at a salon that has not joined yet.
        .not("owner_id", "is", null)
        .order("name");
      if (error) throw error;
      return data;
    },
  });

  const mine = useQuery({
    queryKey: ["my-team-state", userId],
    queryFn: async () => {
      const [owned, requests, places] = await Promise.all([
        supabase.from("businesses").select("id, name").eq("owner_id", userId).limit(1),
        supabase
          .from("staff_join_requests")
          .select("business_id")
          .eq("user_id", userId)
          .eq("status", "pending"),
        supabase.from("staff").select("business_id").eq("user_id", userId),
      ]);
      for (const { error } of [owned, requests, places]) if (error) throw error;
      return {
        owns: owned.data?.[0]?.name ?? null,
        waiting: (requests.data ?? []).map((r) => r.business_id),
        worksAt: (places.data ?? []).map((p) => p.business_id),
      };
    },
  });

  const send = useMutation({
    mutationFn: () => askToJoin({ data: { businessId: picked!, title } }),
    // A full load, so the salon side starts with what is true now.
    onSuccess: () => window.location.assign(mine.data?.worksAt.length ? MY_SALONS : "/admin"),
  });

  if (salons.isLoading || mine.isLoading)
    return <div className="h-72 animate-pulse rounded-3xl bg-muted" />;
  if (salons.isError || mine.isError)
    return (
      <div className="space-y-4 text-center">
        <p className="text-lg">{t("load_error")}</p>
        <Button
          variant="outline"
          size="lg"
          onClick={() => {
            void salons.refetch();
            void mine.refetch();
          }}
        >
          {t("retry")}
        </Button>
      </div>
    );

  const { owns, waiting, worksAt } = mine.data!;

  // An owner has their own salon to run: that is where this page sends them.
  if (owns)
    return (
      <div className="flex flex-col items-center text-center">
        <PropImage name="shop" className="size-52" />
        <h1 className="mt-4 text-balance text-h1">{t("join_owner", { v1: owns })}</h1>
        <p className="mt-2 text-lg">{t("join_owner_sub")}</p>
        <Button variant="lime" size="lg" className="mt-6 w-full" asChild>
          <a href="/admin">{t("join_owner_go")}</a>
        </Button>
      </div>
    );

  if (picked && worksAt.includes(picked))
    return (
      <div className="flex flex-col items-center text-center">
        <PropImage name="team" className="size-52" />
        <h1 className="mt-4 text-h1">{t("join_ready")}</h1>
        <Button variant="lime" size="lg" className="mt-6 w-full" asChild>
          <a href="/admin/my-appointments">{t("join_open")}</a>
        </Button>
      </div>
    );

  if (picked && waiting.includes(picked))
    return (
      <div className="flex flex-col items-center text-center">
        <PropImage name="waiting" className="size-52" />
        <h1 className="mt-4 text-balance text-h1">
          {t("join_wait", { v1: salons.data!.find((s) => s.id === picked)?.name ?? t("salon") })}
        </h1>
        <p className="mt-2 text-lg">{t("join_wait_sub")}</p>
        <Button variant="lime" size="lg" className="mt-6 w-full" asChild>
          <a href={worksAt.length ? MY_SALONS : "/admin"}>{t("join_space")}</a>
        </Button>
      </div>
    );

  const salon = salons.data!.find((s) => s.id === picked);
  const q = term.trim().toLowerCase();
  const taken = [...waiting, ...worksAt];
  const found = salons
    .data!.filter((s) => !taken.includes(s.id))
    .filter((s) => !q || `${s.name} ${s.city} ${s.area}`.toLowerCase().includes(q))
    .slice(0, 8);

  if (!salon)
    return (
      <div className="space-y-5">
        <h1 className="text-h1">{t("join_where")}</h1>
        <label className="field flex h-14 items-center gap-3">
          <Search className="size-5 shrink-0" />
          <input
            type="search"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder={t("join_search")}
            aria-label={t("join_search")}
            className="h-full min-w-0 flex-1 bg-transparent text-lg outline-none"
          />
        </label>
        {found.length === 0 ? (
          <p className="text-lg">{t("join_none")}</p>
        ) : (
          <div className="grid gap-2">
            {found.map((s) => (
              <Choice key={s.id} on={false} onClick={() => setPicked(s.id)}>
                <span className="min-w-0 py-2">
                  <span className="block truncate text-lg">{s.name}</span>
                  <span className="block truncate font-normal text-muted-foreground">
                    {[...new Set([s.area, s.city])].filter(Boolean).join(", ")}
                  </span>
                </span>
              </Choice>
            ))}
          </div>
        )}
      </div>
    );

  return (
    <div className="flex flex-1 flex-col gap-6 lg:flex-none">
      <div className="flex items-center gap-3 rounded-3xl border bg-card p-4">
        <div className="min-w-0 flex-1">
          <p className="truncate text-h3">{salon.name}</p>
          <button
            type="button"
            onClick={() => setPicked(null)}
            className="min-h-11 font-semibold underline underline-offset-4"
          >
            {t("join_change")}
          </button>
        </div>
      </div>
      <Choices
        legend={t("join_role")}
        options={roles.options}
        value={[title]}
        onToggle={setTitle}
      />
      <ActionBar className="-mx-5 px-5">
        <Problem message={send.isError ? "error" : null} />
        <Button
          variant="lime"
          size="lg"
          className="w-full"
          disabled={send.isPending}
          onClick={() => send.mutate()}
        >
          {send.isPending && <Loader className="animate-spin" />}
          {t("join_send")}
        </Button>
      </ActionBar>
    </div>
  );
}
