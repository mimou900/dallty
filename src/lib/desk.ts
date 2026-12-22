import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { CURRENCY, useManagedBusinesses, useMyMembership, useMyStaffRecord } from "@/lib/admin";
import { changeAppointment, listAgenda, markNoShow } from "@/lib/booking-ops.functions";
import { formatMoney } from "@/lib/countries";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

export type Appointment = Awaited<ReturnType<typeof listAgenda>>[number];

/* ------------------------------ which business ------------------------------ */

const KEY = "dallty:desk-business";
const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};

/** The business being managed and what this account may do there. One business at a
 *  time; an owner of several switches in the header and the choice is remembered. */
export function useDesk() {
  const { user, hasRole } = useAuth();
  const { lang } = useLocale();
  const { isStaffOnly, staffId, isLoading: staffLoading } = useMyStaffRecord();
  const businessesQuery = useManagedBusinesses();
  const businesses = useMemo(() => businessesQuery.data ?? [], [businessesQuery.data]);
  const stored = useSyncExternalStore(
    subscribe,
    () => window.localStorage.getItem(KEY),
    () => null,
  );
  const business = businesses.find((b) => b.id === stored) ?? businesses[0] ?? null;
  const membership = useMyMembership(business?.id ?? null);
  const role = membership.data?.isPrimaryOwner ? null : (membership.data?.roleKey ?? null);
  const isFrontDesk = role === "receptionist" || role === "confirmation_member";
  const currency = business?.currency ?? CURRENCY;

  const setBusinessId = useCallback((id: string) => {
    window.localStorage.setItem(KEY, id);
    listeners.forEach((cb) => cb());
  }, []);

  return {
    business,
    businesses,
    setBusinessId,
    isLoading: businessesQuery.isLoading || staffLoading,
    isOwnerAccount: business?.owner_id === user?.id,
    isPlatformAdmin: hasRole("admin") || hasRole("super_admin"),
    /** A specialist: sees and changes only their own book. */
    isStaffOnly,
    staffId,
    /** Reception and confirmation roles never see the business's income. */
    frontDeskRole: isFrontDesk ? role : null,
    canSeeIncome: !isStaffOnly && !isFrontDesk,
    canTakePayment: !isStaffOnly && role !== "confirmation_member",
    money: (amount: number) => formatMoney(amount, currency, lang),
    currency,
  };
}

/* ------------------------------- appointments ------------------------------- */

export function useAgenda(from: Date, to: Date, status?: Appointment["status"]) {
  const { business } = useDesk();
  const fetchAgenda = useServerFn(listAgenda);
  const businessId = business?.id ?? null;
  return useQuery({
    queryKey: ["agenda", businessId, from.toISOString(), to.toISOString(), status ?? "all"],
    enabled: Boolean(businessId),
    queryFn: () =>
      fetchAgenda({
        data: { businessId: businessId!, from: from.toISOString(), to: to.toISOString(), status },
      }),
  });
}

/** A new request shows up by itself, no refresh needed. Mounted once, in the shell. */
export function useAgendaLive() {
  const { business } = useDesk();
  const queryClient = useQueryClient();
  const businessId = business?.id;
  useEffect(() => {
    if (!businessId) return;
    const channel = supabase
      .channel(`desk-${businessId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "bookings",
          filter: `business_id=eq.${businessId}`,
        },
        () => void queryClient.invalidateQueries({ queryKey: ["agenda"] }),
      )
      .subscribe();
    return () => {
      void supabase.removeChannel(channel);
    };
  }, [businessId, queryClient]);
}

/** Every list that shows appointments, old and new. */
export function useRefreshAppointments() {
  const queryClient = useQueryClient();
  return () => {
    for (const key of ["agenda", "admin-bookings", "business-customers", "slots"])
      void queryClient.invalidateQueries({ queryKey: [key] });
  };
}

/** Server refusals in plain words. */
export function useDeskError() {
  const { t } = useTranslation("desk");
  return (error: unknown) => {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("SLOT_UNAVAILABLE")) return t("err_slot");
    if (message.includes("SPECIALIST_UNAVAILABLE") || message.includes("NO_ELIGIBLE"))
      return t("err_specialist");
    if (message.includes("NOT_MODIFIABLE") || message.includes("NOT_FOUND"))
      return t("err_changed");
    if (message.includes("NOT_AUTHORIZED")) return t("err_not_allowed");
    return t("err_generic");
  };
}

type Change =
  | { action: "accept" | "cancel" | "complete" | "reopen" | "no_show" }
  | { action: "move"; startsAt: string; staffId?: string }
  | { action: "note"; note: string };

const DONE_MESSAGE = {
  accept: "done_accept",
  cancel: "done_cancel",
  complete: "done_complete",
  reopen: "done_reopen",
  no_show: "done_no_show",
  move: "done_move",
  note: "done_note",
} as const;

export function useChangeAppointment(onDone?: () => void) {
  const { t } = useTranslation("desk");
  const change = useServerFn(changeAppointment);
  const noShow = useServerFn(markNoShow);
  const refresh = useRefreshAppointments();
  const explain = useDeskError();
  return useMutation({
    mutationFn: async ({ id, ...c }: Change & { id: string }): Promise<void> => {
      if (c.action === "no_show") await noShow({ data: { bookingId: id } });
      else await change({ data: { bookingId: id, ...c } });
    },
    onSuccess: (_, { action }) => {
      toast.success(t(DONE_MESSAGE[action]));
      onDone?.();
    },
    onError: (e) => toast.error(explain(e)),
    onSettled: refresh,
  });
}

export function useServiceName() {
  const { lang } = useLocale();
  return (a: Pick<Appointment, "serviceName" | "serviceNameAr">) =>
    lang === "ar" ? a.serviceNameAr : a.serviceName;
}
