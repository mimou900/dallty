import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useManagedStaff } from "@/features/desk/queries/staff";

export const SERVICE_CATEGORIES = [
  "hair",
  "barber",
  "nails",
  "spa",
  "facial",
  "makeup",
  "waxing",
  "laser",
  "massage",
  "general",
] as const;

export function useManagedServices(businessIds: string[]) {
  return useQuery({
    queryKey: ["admin-services", businessIds],
    enabled: businessIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("services")
        .select(
          "id, business_id, name, category, description, duration_minutes, price, discount_price, is_active, image_url, deposit, processing_minutes, cleanup_minutes, tag, created_at",
        )

        .in("business_id", businessIds)
        .order("category");
      if (error) throw error;
      return data;
    },
  });
}

/* ------------------------- staff ↔ service assignment ------------------------ */

export function useStaffServices(businessIds: string[]) {
  const staff = useManagedStaff(businessIds);
  const staffIds = useMemo(() => (staff.data ?? []).map((s) => s.id), [staff.data]);

  return useQuery({
    queryKey: ["admin-staff-services", staffIds],
    enabled: staffIds.length > 0,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("staff_services")
        .select("id, staff_id, service_id, custom_price, custom_duration_minutes")
        .in("staff_id", staffIds);
      if (error) throw error;
      return data;
    },
  });
}

/** Adds or removes a staff ↔ service link. */
export function useToggleStaffService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { staffId: string; serviceId: string; enabled: boolean }) => {
      if (vars.enabled) {
        const { error } = await supabase
          .from("staff_services")
          .insert({ staff_id: vars.staffId, service_id: vars.serviceId });
        if (error && !error.message.includes("duplicate")) throw error;
      } else {
        const { error } = await supabase
          .from("staff_services")
          .delete()
          .eq("staff_id", vars.staffId)
          .eq("service_id", vars.serviceId);
        if (error) throw error;
      }
    },
    onSuccess: () => invalidateCatalogue(queryClient),
  });
}

export type StaffServiceAssignment = {
  serviceId: string;
  customPrice: number | null;
  customDuration: number | null;
};

/**
 * Replaces the full service list of one specialist, keeping optional custom
 * price / duration overrides per service.
 */
export function useSaveStaffServices() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (vars: { staffId: string; assignments: StaffServiceAssignment[] }) => {
      const { error: delError } = await supabase
        .from("staff_services")
        .delete()
        .eq("staff_id", vars.staffId);
      if (delError) throw delError;
      if (!vars.assignments.length) return;
      const { error } = await supabase.from("staff_services").insert(
        vars.assignments.map((a) => ({
          staff_id: vars.staffId,
          service_id: a.serviceId,
          custom_price: a.customPrice,
          custom_duration_minutes: a.customDuration,
        })),
      );
      if (error) throw error;
    },
    onSuccess: () => invalidateCatalogue(queryClient),
  });
}

export function invalidateCatalogue(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ["admin-staff-services"] });
  queryClient.invalidateQueries({ queryKey: ["admin-services"] });
  queryClient.invalidateQueries({ queryKey: ["admin-staff"] });
  queryClient.invalidateQueries({ queryKey: ["admin-businesses"] });
  queryClient.invalidateQueries({ queryKey: ["businesses"] });
}

export type ServiceInput = {
  id?: string;
  business_id: string;
  name: string;
  category: string;
  description: string | null;
  duration_minutes: number;
  price: number;
  discount_price: number | null;
  is_active: boolean;
  image_url: string | null;
  deposit: number | null;
  processing_minutes: number;
  cleanup_minutes: number;
  tag: string | null;
};

export function useSaveService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: ServiceInput) => {
      // Explicit field map, not a spread of `input` — closes a mass-assignment code smell
      // flagged in the Project 03 security audit (RLS's WITH CHECK on business_id already
      // blocked cross-business reassignment, but an explicit list means a future column
      // added to this table can't silently become writable here without a deliberate edit).
      const fields = {
        business_id: input.business_id,
        name: input.name,
        category: input.category,
        description: input.description,
        duration_minutes: input.duration_minutes,
        price: input.price,
        discount_price: input.discount_price,
        is_active: input.is_active,
        image_url: input.image_url,
        deposit: input.deposit,
        processing_minutes: input.processing_minutes,
        cleanup_minutes: input.cleanup_minutes,
        tag: input.tag,
      };
      if (input.id) {
        const { error } = await supabase.from("services").update(fields).eq("id", input.id);
        if (error) throw error;
        return input.id;
      }
      const { data, error } = await supabase.from("services").insert(fields).select("id").single();
      if (error) throw error;
      return data.id as string;
    },
    onSuccess: () => invalidateCatalogue(queryClient),
  });
}

export function useDeleteService() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("services").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => invalidateCatalogue(queryClient),
  });
}
