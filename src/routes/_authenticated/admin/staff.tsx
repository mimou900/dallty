import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Check, ChevronRight, Clock, Plus, Send } from "@/components/icons";

import { Problem, SalonSelect, useRoles } from "@/features/desk/components/form-parts";
import { ListingReadiness } from "@/features/desk/components/listing-readiness";
import { PersonForm, type PersonDraft } from "@/features/desk/components/person-form";
import { PropImage } from "@/components/shared/prop-image";
import { Avatar } from "@/components/shared/tiles";
import { ListSkeleton } from "@/components/shared/skeletons";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { FullPage } from "@/components/ui/full-page";
import { useActiveCurrency, useManagedBusinesses } from "@/features/desk/queries/businesses";
import {
  useManagedStaff,
  useStaffDayRules,
  useStaffSchedules,
} from "@/features/desk/queries/staff";
import { useManagedServices, useStaffServices } from "@/features/desk/queries/services";
import { dayKey } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import {
  inviteStaffMember,
  listStaffAccess,
  reviewStaffRequest,
  sendStaffPasswordLink,
} from "@/features/desk/api/staff-access.functions";

export const Route = createFileRoute("/_authenticated/admin/staff")({
  head: () => ({ meta: [{ title: "Team — Dallty Business" }] }),
  component: TeamPage,
});

function TeamPage() {
  const { t } = useTranslation("desk");
  const navigate = useNavigate();
  const roles = useRoles();
  const currency = useActiveCurrency();
  const businessesQuery = useManagedBusinesses();
  const businesses = businessesQuery.data ?? [];
  const [chosen, setChosen] = useState<string | null>(null);
  const business = businesses.find((b) => b.id === chosen) ?? businesses[0] ?? null;
  const businessId = business?.id ?? null;
  const ids = useMemo(() => (businessId ? [businessId] : []), [businessId]);

  const team = useManagedStaff(ids);
  const services = useManagedServices(ids);
  const links = useStaffServices(ids);
  const staffIds = useMemo(() => (team.data ?? []).map((s) => s.id), [team.data]);
  const schedules = useStaffSchedules(staffIds);
  const dayRules = useStaffDayRules(staffIds);
  const [draft, setDraft] = useState<PersonDraft | null>(null);

  const fetchAccess = useServerFn(listStaffAccess);
  const invite = useServerFn(inviteStaffMember);
  const reset = useServerFn(sendStaffPasswordLink);
  const review = useServerFn(reviewStaffRequest);

  const access = useQuery({
    queryKey: ["staff-access", businessId],
    enabled: Boolean(businessId),
    queryFn: () => fetchAccess({ data: { businessId: businessId! } }),
  });
  const requests = access.data?.requests ?? [];

  const answer = useMutation({
    mutationFn: (vars: { requestId: string; approve: boolean }) => review({ data: vars }),
    onSuccess: () => {
      void access.refetch();
      void team.refetch();
    },
  });

  async function sendMail(action: () => Promise<{ sent: boolean }>) {
    try {
      const { sent } = await action();
      if (sent) toast.success(t("sent"));
      else toast.error(t("not_sent"));
      void access.refetch();
    } catch (err) {
      const owner = err instanceof Error && err.message.includes("OWNER_ACCOUNT");
      toast.error(t(owner ? "team_owner_email" : "not_sent"));
    }
  }

  /** The person signs in with their phone and lands on this salon. */
  async function shareInvitation() {
    const url = `${window.location.origin}/staff/signup?salon=${businessId}`;
    const text = t("team_invite_text", { v1: business!.name });
    try {
      if (navigator.share) await navigator.share({ title: text, text, url });
      else {
        await navigator.clipboard.writeText(url);
        toast.success(t("team_copied"));
      }
    } catch (err) {
      // Closing the share window is not a problem.
      if ((err as Error).name !== "AbortError") toast.error(t("error"));
    }
  }

  if (businessesQuery.isLoading || team.isLoading || services.isLoading || links.isLoading)
    return <ListSkeleton />;
  if (team.isError || services.isError || links.isError)
    return <p className="py-8 text-center text-lg">{t("load_error")}</p>;
  if (!businessId) return null;

  const people = team.data ?? [];
  const active = people.filter((p) => p.is_active);
  const activeServices = (services.data ?? []).filter((s) => s.is_active);
  const servicesOf = (staffId: string) =>
    (links.data ?? []).filter(
      (l) => l.staff_id === staffId && activeServices.some((s) => s.id === l.service_id),
    );
  const hasHours = (staffId: string) =>
    (schedules.data ?? []).some((r) => r.staff_id === staffId) ||
    (dayRules.data?.dayHours ?? []).some((r) => r.staff_id === staffId);

  const today = dayKey(new Date());
  const worksToday = (staffId: string) =>
    !(dayRules.data?.timeOff ?? []).some((r) => r.staff_id === staffId && r.day === today) &&
    ((dayRules.data?.dayHours ?? []).some((r) => r.staff_id === staffId && r.day === today) ||
      (schedules.data ?? []).some(
        (r) => r.staff_id === staffId && r.weekday === new Date().getDay(),
      ));

  const openNew = () =>
    setDraft({
      businessId,
      name: "",
      title: people[0]?.title ?? "Barber",
      avatarUrl: null,
      isActive: true,
      email: "",
      phone: "",
      hasLogin: false,
      bio: "",
      years: "",
      languages: "",
      certificates: "",
      portfolio: [],
      social: {},
      // Most people in a small salon do everything: untick instead of ticking.
      assignments: activeServices.map((s) => ({
        serviceId: s.id,
        customPrice: null,
        customDuration: null,
      })),
    });

  const openEdit = (p: (typeof people)[number]) => {
    const account = access.data?.accounts.find((a) => a.staffId === p.id);
    setDraft({
      id: p.id,
      businessId: p.business_id,
      name: p.full_name,
      title: p.title,
      avatarUrl: p.avatar_url,
      isActive: p.is_active,
      email: account && (account.email ?? ""),
      phone: account && (account.phone ?? ""),
      hasLogin: account?.hasLogin ?? false,
      bio: p.bio ?? "",
      years: p.experience_years ? String(p.experience_years) : "",
      languages: (p.languages ?? []).join(", "),
      certificates: (p.certificates ?? []).join(", "),
      portfolio: p.portfolio ?? [],
      social: (p.social_links ?? {}) as Record<string, string>,
      assignments: (links.data ?? [])
        .filter((l) => l.staff_id === p.id)
        .map((l) => ({
          serviceId: l.service_id,
          customPrice: l.custom_price ?? null,
          customDuration: l.custom_duration_minutes ?? null,
        })),
    });
  };

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <SalonSelect salons={businesses} value={businessId} onChange={setChosen} />

      {requests.length > 0 && (
        <section className="rounded-3xl bg-pink-soft p-4">
          <h2 className="text-h3">
            {t("team_requests")} · {requests.length}
          </h2>
          <ul className="mt-3 space-y-3">
            {requests.map((r) => (
              <li key={r.id} className="rounded-2xl bg-card p-4">
                <p className="text-lg font-semibold">{r.fullName}</p>
                <p>
                  {roles.label(r.title)}
                  {r.phone && (
                    <>
                      {" · "}
                      <bdi dir="ltr">{r.phone}</bdi>
                    </>
                  )}
                </p>
                {r.message && <p className="text-muted-foreground">{r.message}</p>}
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <Button
                    variant="default"
                    size="lg"
                    disabled={answer.isPending}
                    onClick={() => answer.mutate({ requestId: r.id, approve: true })}
                  >
                    <Check />
                    {t("accept")}
                  </Button>
                  <Button
                    variant="outline"
                    size="lg"
                    disabled={answer.isPending}
                    onClick={() => answer.mutate({ requestId: r.id, approve: false })}
                  >
                    {t("refuse")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <Problem message={answer.isError ? "error" : null} />
        </section>
      )}

      {people.length > 0 && schedules.isSuccess && (
        <ListingReadiness
          activeServices={activeServices.length}
          activeStaff={active.length}
          linkedPairs={active.filter((p) => servicesOf(p.id).length > 0).length}
          staffWithHours={active.filter((p) => hasHours(p.id)).length}
        />
      )}

      <Button variant="outline" size="lg" className="w-full" onClick={() => void shareInvitation()}>
        <Send className="rtl:-scale-x-100" />
        {t("team_invite")}
      </Button>

      {people.length === 0 ? (
        <div className="flex flex-col items-center py-6 text-center">
          <PropImage name="team" className="size-44" />
          <p className="mt-2 text-h3">{t("team_empty")}</p>
        </div>
      ) : (
        <ul className="space-y-3">
          {people.map((p) => (
            <li key={p.id} className="rounded-3xl border bg-card p-3">
              <button
                type="button"
                onClick={() => openEdit(p)}
                className="press flex w-full items-center gap-3 text-start"
              >
                <Avatar name={p.full_name} photo={p.avatar_url} className="size-16 text-2xl" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-lg font-semibold">{p.full_name}</span>
                  <span className="block truncate text-muted-foreground">
                    {roles.label(p.title)}
                    {" · "}
                    {!p.is_active
                      ? t("team_paused")
                      : t(worksToday(p.id) ? "team_here_today" : "team_off_today")}
                  </span>
                  {activeServices.length > 0 && servicesOf(p.id).length === 0 && (
                    <span className="block font-semibold text-destructive">
                      {t("team_no_services")}
                    </span>
                  )}
                </span>
                <ChevronRight className="size-5 shrink-0 rtl:rotate-180" />
              </button>
              <Link
                to="/admin/availability"
                search={{ staff: p.id }}
                className="press mt-3 flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-secondary font-semibold"
              >
                <Clock className="size-5" />
                {t(schedules.isSuccess && !hasHours(p.id) ? "team_no_hours" : "nav_hours")}
              </Link>
            </li>
          ))}
        </ul>
      )}

      <ActionBar aboveTabs>
        <Button variant="lime" size="lg" className="w-full" onClick={openNew}>
          <Plus />
          {t("team_add")}
        </Button>
      </ActionBar>

      <FullPage
        open={Boolean(draft)}
        onOpenChange={(open) => !open && setDraft(null)}
        title={draft?.id ? draft.name : t("team_add")}
      >
        {draft && (
          <PersonForm
            start={draft}
            services={activeServices.map((s) => ({
              id: s.id,
              name: s.name,
              price: Number(s.price),
            }))}
            currency={currency}
            onDone={(savedId, isNew) => {
              setDraft(null);
              void access.refetch();
              // A new person can't be booked without hours, so that is the next screen.
              if (savedId && isNew)
                void navigate({ to: "/admin/availability", search: { staff: savedId } });
            }}
            onSendLogin={(staffId, email) =>
              sendMail(() => invite({ data: { staffId, email, origin: window.location.origin } }))
            }
            onResetPassword={(staffId) =>
              sendMail(() => reset({ data: { staffId, origin: window.location.origin } }))
            }
          />
        )}
      </FullPage>
    </div>
  );
}
