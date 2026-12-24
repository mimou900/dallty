import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Loader, Search } from "@/components/icons";

import { Choice, Choices, Problem, useRoles } from "@/features/desk/components/form-parts";
import { AccountGate, type AccountProfile } from "@/features/auth/components/account-gate";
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

function JoinPage() {
  const { salon } = Route.useSearch();
  const { t } = useTranslation("desk");
  return (
    <SimplePage prop="tools" business>
      <AccountGate
        title={t("join_phone")}
        next={salon ? `/staff/signup?salon=${salon}` : "/staff/signup"}
      >
        {(user, profile) => <Join userId={user.id} profile={profile} invitedTo={salon} />}
      </AccountGate>
    </SimplePage>
  );
}

function Join({
  userId,
  profile,
  invitedTo,
}: {
  userId: string;
  profile: AccountProfile;
  invitedTo?: string;
}) {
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
        .order("name");
      if (error) throw error;
      return data;
    },
  });

  const mine = useQuery({
    queryKey: ["my-team-state", userId],
    queryFn: async () => {
      const [requests, member] = await Promise.all([
        supabase
          .from("staff_join_requests")
          .select("id, status, business_id, businesses(name)")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(1),
        supabase.from("staff").select("id").eq("user_id", userId).limit(1),
      ]);
      if (requests.error) throw requests.error;
      if (member.error) throw member.error;
      return { request: requests.data[0] ?? null, isMember: member.data.length > 0 };
    },
  });

  const send = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("staff_join_requests").insert({
        user_id: userId,
        business_id: picked!,
        full_name: profile.name,
        title,
        phone: profile.phone,
      });
      if (error) throw error;
    },
    onSuccess: () => mine.refetch(),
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

  const { request, isMember } = mine.data!;
  const requestSalon = (request?.businesses as { name?: string } | null)?.name ?? t("salon");

  if (isMember)
    return (
      <div className="flex flex-col items-center text-center">
        <PropImage name="team" className="size-52" />
        <h1 className="mt-4 text-h1">{t("join_ready")}</h1>
        <Button variant="lime" size="lg" className="mt-6 w-full" asChild>
          {/* A full load, so the new access is known. */}
          <a href="/admin/my-appointments">{t("join_open")}</a>
        </Button>
      </div>
    );

  if (request?.status === "pending")
    return (
      <div className="flex flex-col items-center text-center">
        <PropImage name="waiting" className="size-52" />
        <h1 className="mt-4 text-balance text-h1">{t("join_wait", { v1: requestSalon })}</h1>
        <p className="mt-2 text-lg">{t("join_wait_sub")}</p>
        <Button
          variant="outline"
          size="lg"
          className="mt-6 w-full"
          disabled={mine.isFetching}
          onClick={() => void mine.refetch()}
        >
          {mine.isFetching && <Loader className="animate-spin" />}
          {t("join_check")}
        </Button>
      </div>
    );

  const salon = salons.data!.find((s) => s.id === picked);
  const q = term.trim().toLowerCase();
  const found = salons
    .data!.filter((s) => !q || `${s.name} ${s.city} ${s.area}`.toLowerCase().includes(q))
    .slice(0, 8);

  if (!salon)
    return (
      <div className="space-y-5">
        {request?.status === "rejected" && (
          <p className="rounded-2xl bg-secondary p-4 font-semibold">
            {t("join_refused", { v1: requestSalon })}
          </p>
        )}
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
