import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { BadgeCheck, CheckCircle2, CircleAlert, ShieldAlert, Store } from "lucide-react";

import { ProfileAvatar } from "@/components/dallty/profile-kit";
import { VerifiedBadge } from "@/components/dallty/verified-badge";
import { proParam } from "@/lib/public-profile";
import { useAuth } from "@/hooks/use-auth";
import {
  READINESS_CHECKS,
  listMarketplaceQueue,
  listSalonProfessionals,
  setMarketplaceStatus,
  setProfessionalVerified,
  setSalonVerified,
  type MarketplaceStatus,
} from "@/lib/marketplace.functions";

export const Route = createFileRoute("/_authenticated/admin/platform/marketplace")({
  head: () => ({
    meta: [
      { title: "Marketplace approvals — Dallty Platform" },
      {
        name: "description",
        content:
          "Review businesses submitted to the Dallty marketplace, approve or reject listings and grant the Verified by Dallty badge.",
      },
      { property: "og:title", content: "Marketplace approvals — Dallty Platform" },
      {
        property: "og:description",
        content: "Super Admin review queue for marketplace listings and verification badges.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: PlatformMarketplacePage,
});

const FILTERS = ["pending_review", "approved", "rejected", "hidden", "draft", "all"] as const;

const STATUS_STYLES: Record<string, string> = {
  draft: "bg-secondary text-muted-foreground",
  pending_review: "bg-gold/20 text-foreground",
  approved: "bg-primary/20 text-foreground",
  rejected: "bg-destructive/15 text-destructive",
  hidden: "bg-secondary text-muted-foreground",
};

function PlatformMarketplacePage() {
  const { hasRole, loading } = useAuth();
  const isSuper = hasRole("super_admin");
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("pending_review");
  const [notes, setNotes] = useState<Record<string, string>>({});

  const fetchQueue = useServerFn(listMarketplaceQueue);
  const updateStatus = useServerFn(setMarketplaceStatus);
  const updateVerified = useServerFn(setSalonVerified);

  const queue = useQuery({
    queryKey: ["platform-marketplace"],
    enabled: isSuper,
    queryFn: () => fetchQueue(),
  });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["platform-marketplace"] });

  const statusMutation = useMutation({
    mutationFn: (vars: { businessId: string; status: MarketplaceStatus; note?: string }) =>
      updateStatus({ data: vars }),
    onSuccess: () => {
      toast.success("Marketplace status updated");
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update listing"),
  });

  const verifyMutation = useMutation({
    mutationFn: (vars: { businessId: string; verified: boolean }) => updateVerified({ data: vars }),
    onSuccess: (_d, vars) => {
      toast.success(vars.verified ? "Verification granted" : "Verification removed");
      invalidate();
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update verification"),
  });

  const rows = useMemo(
    () => (queue.data ?? []).filter((s) => filter === "all" || s.marketplace_status === filter),
    [queue.data, filter],
  );

  if (loading) return <p className="text-sm text-muted-foreground">Loading…</p>;

  if (!isSuper) {
    return (
      <div className="rounded-3xl glass p-8 text-center">
        <ShieldAlert className="mx-auto size-8 text-destructive" />
        <h2 className="mt-3 text-lg font-extrabold">Super Admin only</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Marketplace approval and verification are reserved for the Dallty platform team.
        </p>
      </div>
    );
  }

  const counts = FILTERS.reduce<Record<string, number>>((acc, f) => {
    acc[f] =
      f === "all"
        ? (queue.data ?? []).length
        : (queue.data ?? []).filter((s) => s.marketplace_status === f).length;
    return acc;
  }, {});

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`press min-h-10 rounded-2xl px-4 text-sm font-bold ${
              filter === f ? "bg-primary text-primary-foreground" : "glass-soft"
            }`}
          >
            {f.replace("_", " ")} · {counts[f] ?? 0}
          </button>
        ))}
      </div>

      {queue.isLoading ? (
        <p className="text-sm text-muted-foreground">Loading marketplace queue…</p>
      ) : rows.length === 0 ? (
        <div className="rounded-3xl glass p-8 text-center">
          <Store className="mx-auto size-8 text-muted-foreground" />
          <p className="mt-3 text-sm text-muted-foreground">Nothing in this state.</p>
        </div>
      ) : (
        <div className="grid gap-3">
          {rows.map((s) => {
            const readiness = s.readiness;
            const missing = READINESS_CHECKS.filter((c) => !readiness?.[c.key]);
            const note = notes[s.id] ?? "";
            return (
              <article key={s.id} className="rounded-3xl glass p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="flex items-center gap-2 truncate text-lg font-extrabold">
                      {s.name}
                      {s.is_verified ? (
                        <BadgeCheck className="size-4 fill-[#0095f6] text-white" />
                      ) : null}
                    </h2>
                    <p className="mt-0.5 text-sm text-muted-foreground">
                      {s.city}
                      {s.country ? `, ${s.country}` : ""}
                      {s.submitted_at
                        ? ` · submitted ${new Date(s.submitted_at).toLocaleDateString()}`
                        : ""}
                    </p>
                  </div>
                  <span
                    className={`rounded-2xl px-3 py-1 text-xs font-bold ${
                      STATUS_STYLES[s.marketplace_status] ?? "bg-secondary"
                    }`}
                  >
                    {s.marketplace_status.replace("_", " ")}
                  </span>
                </div>

                <ul className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  {READINESS_CHECKS.map((c) => {
                    const ok = Boolean(readiness?.[c.key]);
                    return (
                      <li key={c.key} className="flex items-center gap-2 text-sm">
                        {ok ? (
                          <CheckCircle2 className="size-4 shrink-0 text-primary" />
                        ) : (
                          <CircleAlert className="size-4 shrink-0 text-gold" />
                        )}
                        <span className={ok ? "" : "text-muted-foreground"}>{c.label}</span>
                      </li>
                    );
                  })}
                </ul>

                <textarea
                  value={note}
                  onChange={(e) => setNotes((n) => ({ ...n, [s.id]: e.target.value }))}
                  placeholder="Review note for the owner (shown on their marketplace page)"
                  rows={2}
                  className="field mt-3"
                />

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={missing.length > 0 || statusMutation.isPending}
                    onClick={() =>
                      statusMutation.mutate({
                        businessId: s.id,
                        status: "approved",
                        note: note || undefined,
                      })
                    }
                    title={missing.length ? `${missing.length} requirement(s) missing` : undefined}
                    className="press min-h-10 rounded-2xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-40"
                  >
                    Approve listing
                  </button>
                  <button
                    type="button"
                    disabled={statusMutation.isPending}
                    onClick={() =>
                      statusMutation.mutate({
                        businessId: s.id,
                        status: "rejected",
                        note: note || undefined,
                      })
                    }
                    className="press min-h-10 rounded-2xl bg-destructive/15 px-4 text-sm font-bold text-destructive"
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    disabled={statusMutation.isPending}
                    onClick={() =>
                      statusMutation.mutate({
                        businessId: s.id,
                        status: "hidden",
                        note: note || undefined,
                      })
                    }
                    className="press min-h-10 rounded-2xl bg-secondary px-4 text-sm font-bold"
                  >
                    Hide
                  </button>
                  <button
                    type="button"
                    disabled={statusMutation.isPending}
                    onClick={() => statusMutation.mutate({ businessId: s.id, status: "draft" })}
                    className="press min-h-10 rounded-2xl bg-secondary px-4 text-sm font-bold"
                  >
                    Send back to draft
                  </button>
                  <button
                    type="button"
                    disabled={verifyMutation.isPending}
                    onClick={() =>
                      verifyMutation.mutate({ businessId: s.id, verified: !s.is_verified })
                    }
                    className="press min-h-10 rounded-2xl bg-gold/20 px-4 text-sm font-bold"
                  >
                    {s.is_verified ? "Remove verification" : "Grant Verified by Dallty"}
                  </button>
                </div>
                <SalonProfessionals businessId={s.id} />
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Verify people one by one. Loaded only when opened: the queue can be long. */
function SalonProfessionals({ businessId }: { businessId: string }) {
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const fetchPeople = useServerFn(listSalonProfessionals);
  const updateVerified = useServerFn(setProfessionalVerified);
  const queryKey = ["platform-salon-professionals", businessId];

  const people = useQuery({
    queryKey,
    enabled: open,
    queryFn: () => fetchPeople({ data: { businessId } }),
  });
  const verify = useMutation({
    mutationFn: (vars: { staffId: string; verified: boolean }) => updateVerified({ data: vars }),
    onSuccess: (_d, vars) => {
      toast.success(vars.verified ? "Professional verified" : "Verification removed");
      void queryClient.invalidateQueries({ queryKey });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Could not update verification"),
  });

  return (
    <div className="mt-4 border-t pt-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="min-h-11 text-sm font-bold underline underline-offset-4"
      >
        {open ? "Hide professionals" : "Verify professionals"}
      </button>
      {open && people.isLoading && <p className="text-sm text-muted-foreground">Loading…</p>}
      {open && people.isError && (
        <p className="text-sm text-destructive">Could not load the professionals.</p>
      )}
      {open && people.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">No active professionals yet.</p>
      )}
      {open && (
        <ul className="divide-y">
          {people.data?.map((m) => (
            <li key={m.id} className="flex items-center gap-3 py-3">
              <ProfileAvatar
                person
                name={m.full_name}
                src={m.avatar_url}
                className="size-11 text-lg"
              />
              <div className="me-auto min-w-0">
                <a
                  href={`/pro/${proParam(m.full_name, m.id)}`}
                  target="_blank"
                  rel="noreferrer"
                  className="font-semibold underline underline-offset-4"
                >
                  {m.full_name}
                </a>
                {m.is_verified && <VerifiedBadge className="ms-1 align-text-bottom" />}
                <p className="truncate text-sm text-muted-foreground">{m.title}</p>
              </div>
              <button
                type="button"
                disabled={verify.isPending}
                onClick={() => verify.mutate({ staffId: m.id, verified: !m.is_verified })}
                className="press min-h-11 shrink-0 rounded-2xl bg-secondary px-4 text-sm font-bold disabled:opacity-40"
              >
                {m.is_verified ? "Remove" : "Verify"}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
