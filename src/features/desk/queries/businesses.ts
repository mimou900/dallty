import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import { formatMoney } from "@/lib/countries";

export const CURRENCY = "DZD";

/** Money as the reader writes it: "1 500 DZD" in French, "DZD 1,500" in English. */
export function money(value: number | string | null | undefined, currency = CURRENCY) {
  const page = typeof document === "undefined" ? "" : document.documentElement.lang.slice(0, 2);
  const lang = page === "fr" || page === "ar" ? page : "en";
  return formatMoney(value, currency || CURRENCY, lang);
}

/** Currency of the business currently being managed. */
export function useActiveCurrency() {
  const { business } = useActiveBusiness();
  return (business as { currency?: string } | null)?.currency ?? CURRENCY;
}

/** Time zone of the business currently being managed. */
export function useActiveTimezone() {
  const { business } = useActiveBusiness();
  return (business as { timezone?: string } | null)?.timezone ?? undefined;
}

/**
 * Businesses the signed-in account can manage.
 * Owners see only their own businesses, specialists see the business they work at,
 * platform admins see everything.
 */
export function useManagedBusinesses() {
  const { user, hasRole, loading } = useAuth();
  const allowed =
    hasRole("business_owner") ||
    hasRole("specialist") ||
    hasRole("admin") ||
    hasRole("super_admin");
  const isPlatform = hasRole("admin") || hasRole("super_admin");

  return useQuery({
    queryKey: ["admin-businesses", user?.id, isPlatform],
    enabled: Boolean(user) && allowed && !loading,
    queryFn: async () => {
      const columns =
        "id, name, area, city, image_url, opens_at, closes_at, phone, address, status, is_active, is_listed, plan, trial_ends_at, owner_id, country_code, currency, timezone, business_type, categories";

      if (isPlatform) {
        const { data, error } = await supabase.from("businesses").select(columns).order("name");
        if (error) throw error;
        return data;
      }

      const { data: owned, error } = await supabase
        .from("businesses")
        .select(columns)
        .eq("owner_id", user!.id)
        .order("name");
      if (error) throw error;
      if (owned && owned.length) return owned;

      // Project 11: business_memberships (manager/receptionist/confirmation_member/custom
      // role) — checked before the legacy staff-table fallback since a governance-role
      // membership doesn't require a service-delivery staff row at all.
      const { data: memberRows } = await supabase
        .from("business_memberships")
        .select("business_id")
        .eq("user_id", user!.id)
        .eq("status", "active")
        .is("deleted_at", null);
      const memberIds = [...new Set((memberRows ?? []).map((r) => r.business_id))];
      if (memberIds.length) {
        const { data: managed, error: managedError } = await supabase
          .from("businesses")
          .select(columns)
          .in("id", memberIds)
          .order("name");
        if (managedError) throw managedError;
        if (managed && managed.length) return managed;
      }

      // Staff member: fall back to the businesses they are employed at.
      const { data: staffRows } = await supabase
        .from("staff")
        .select("business_id")
        .eq("user_id", user!.id);
      const ids = [...new Set((staffRows ?? []).map((r) => r.business_id))];
      if (!ids.length) return [];
      const { data: employed, error: employedError } = await supabase
        .from("businesses")
        .select(columns)
        .in("id", ids)
        .order("name");
      if (employedError) throw employedError;
      return employed;
    },
  });
}

/**
 * The signed-in user's business_memberships role/permission context for a given business —
 * null if they have no membership row (e.g. they're the businesses.owner_id-column owner, or
 * unrelated to this business). Used to branch-scope views and hide actions the caller's role
 * doesn't grant, mirroring src/lib/server/permissions.server.ts's server-side resolver.
 */
export function useMyMembership(businessId: string | null) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["my-membership", businessId, user?.id],
    enabled: Boolean(businessId && user?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("business_memberships")
        .select("id, role_id, branch_id, is_primary_owner, platform_roles!inner(key, name)")
        .eq("business_id", businessId!)
        .eq("user_id", user!.id)
        .eq("status", "active")
        .is("deleted_at", null)
        .maybeSingle();
      if (error) throw error;
      if (!data) return null;
      return {
        membershipId: data.id,
        roleKey: (data.platform_roles as unknown as { key: string; name: string }).key,
        roleName: (data.platform_roles as unknown as { key: string; name: string }).name,
        branchId: data.branch_id,
        isPrimaryOwner: data.is_primary_owner,
      };
    },
  });
}

/** The business currently being managed (first one for single-location owners). */
export function useActiveBusiness() {
  const businesses = useManagedBusinesses();
  const business = businesses.data?.[0] ?? null;
  return {
    business,
    businessId: business?.id ?? null,
    isLoading: businesses.isLoading,
    businesses: businesses.data ?? [],
  };
}

/** Active branches across the managed business(es) — used by walk-in/branch-scoped UI. */
export function useManagedBranches(businessIds: string[]) {
  return useQuery({
    queryKey: ["admin-branches", businessIds],
    enabled: businessIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("business_branches")
        .select("id, business_id, name, is_main")
        .in("business_id", businessIds)
        .eq("status", "active")
        .order("is_main", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}
