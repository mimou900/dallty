import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import { invalidateCatalogue } from "@/features/desk/queries/services";

/**
 * The staff row belonging to the signed-in account, when they are a specialist
 * rather than an owner/admin. Used to scope the back-office to their own work.
 */
export function useMyStaffRecord() {
  const { user, hasRole, loading } = useAuth();
  const isStaffOnly =
    hasRole("specialist") &&
    !hasRole("business_owner") &&
    !hasRole("admin") &&
    !hasRole("super_admin");

  const query = useQuery({
    queryKey: ["my-staff-record", user?.id],
    enabled: Boolean(user) && hasRole("specialist") && !loading,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("staff")
        .select("id, business_id, full_name, title, avatar_url, is_active")
        .eq("user_id", user!.id)
        .order("created_at")
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  return {
    isStaffOnly,
    staff: query.data ?? null,
    staffId: query.data?.id ?? null,
    businessId: query.data?.business_id ?? null,
    isLoading: loading || query.isLoading,
  };
}

/** Working-hours coverage per staff member — used by the readiness checklist. */
export function useStaffSchedules(staffIds: string[]) {
  return useQuery({
    queryKey: ["admin-staff-schedules", staffIds],
    enabled: staffIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("staff_branch_schedules")
        .select("id, staff_id, weekday, starts_at, ends_at")
        .in("staff_id", staffIds);
      if (error) throw error;
      return data;
    },
  });
}

/** Date-specific overrides + days off, used for "working today" / "next available". */
export function useStaffDayRules(staffIds: string[]) {
  const today = new Date().toISOString().slice(0, 10);
  return useQuery({
    queryKey: ["admin-staff-day-rules", staffIds, today],
    enabled: staffIds.length > 0,
    queryFn: async () => {
      const [off, hours] = await Promise.all([
        supabase
          .from("staff_time_off")
          .select("staff_id, day")
          .in("staff_id", staffIds)
          .gte("day", today),
        supabase
          .from("staff_branch_day_hours")
          .select("staff_id, day, starts_at, ends_at")
          .in("staff_id", staffIds)
          .gte("day", today),
      ]);
      if (off.error) throw off.error;
      if (hours.error) throw hours.error;
      return { timeOff: off.data ?? [], dayHours: hours.data ?? [] };
    },
  });
}

export function useManagedStaff(businessIds: string[]) {
  const { isStaffOnly, staffId } = useMyStaffRecord();
  const onlyMine = isStaffOnly ? staffId : null;

  return useQuery({
    queryKey: ["admin-staff", businessIds, onlyMine],
    enabled: businessIds.length > 0 && (!isStaffOnly || Boolean(onlyMine)),
    queryFn: async () => {
      let query = supabase
        .from("staff")
        .select(
          "id, business_id, full_name, title, avatar_url, is_active, bio, experience_years, languages, certificates, portfolio, social_links, user_id, invited_at, invite_accepted_at",
        )
        .in("business_id", businessIds);
      if (onlyMine) query = query.eq("id", onlyMine);
      const { data, error } = await query.order("full_name");
      if (error) throw error;
      return data;
    },
  });
}

export type StaffInput = {
  id?: string;
  business_id: string;
  full_name: string;
  title: string;
  avatar_url: string | null;
  is_active: boolean;
  /** Contact columns are write-only for owners; reads go through a server fn. */
  email?: string | null;
  phone?: string | null;
  bio?: string | null;
  experience_years?: number | null;
  languages?: string[];
  certificates?: string[];
  portfolio?: string[];
  social_links?: Record<string, string>;
};

export function useSaveStaff() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: StaffInput) => {
      // Explicit field map, not a spread of `input` — see the matching note in
      // useSaveService above (Project 03 security audit).
      const fields = {
        business_id: input.business_id,
        full_name: input.full_name,
        title: input.title,
        avatar_url: input.avatar_url,
        is_active: input.is_active,
        email: input.email,
        phone: input.phone,
        bio: input.bio,
        experience_years: input.experience_years,
        languages: input.languages,
        certificates: input.certificates,
        portfolio: input.portfolio,
        social_links: input.social_links,
      };
      if (input.id) {
        const { error } = await supabase.from("staff").update(fields).eq("id", input.id);
        if (error) throw error;
        return input.id;
      }
      const { data, error } = await supabase.from("staff").insert(fields).select("id").single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: () => invalidateCatalogue(queryClient),
  });
}

export function useDeleteStaff() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("staff").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => invalidateCatalogue(queryClient),
  });
}

/**
 * A salon that has not added its team still takes bookings: they go to one calendar in the
 * salon's own name (`isSalonCalendar`). It is open around the clock, so the salon's opening
 * hours alone decide the times.
 */
export function useCreateSalonCalendar() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (business: { id: string; name: string }) => {
      const { data: branch, error: branchError } = await supabase
        .from("business_branches")
        .select("id")
        .eq("business_id", business.id)
        .eq("is_main", true)
        .single();
      if (branchError) throw branchError;
      const { data: staff, error } = await supabase
        .from("staff")
        .insert({ business_id: business.id, full_name: business.name, title: "", is_active: true })
        .select("id")
        .single();
      if (error) throw error;
      const { error: hoursError } = await supabase.from("staff_branch_schedules").insert(
        [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
          staff_id: staff.id,
          branch_id: branch.id,
          weekday,
          starts_at: "00:00",
          ends_at: "23:59",
        })),
      );
      if (hoursError) throw hoursError;
      return staff.id;
    },
    onSuccess: () => {
      invalidateCatalogue(queryClient);
      void queryClient.invalidateQueries({ queryKey: ["admin-staff-schedules"] });
    },
  });
}
