import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  addMyService,
  saveService,
  setBookable,
  type ServiceToSave,
} from "@/features/desk/api/catalog.functions";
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

export type StaffServiceAssignment = {
  serviceId: string;
  customPrice: number | null;
  customDuration: number | null;
};

export function invalidateCatalogue(queryClient: ReturnType<typeof useQueryClient>) {
  queryClient.invalidateQueries({ queryKey: ["admin-staff-services"] });
  queryClient.invalidateQueries({ queryKey: ["admin-staff-schedules"] });
  queryClient.invalidateQueries({ queryKey: ["admin-services"] });
  queryClient.invalidateQueries({ queryKey: ["admin-staff"] });
  queryClient.invalidateQueries({ queryKey: ["admin-businesses"] });
  queryClient.invalidateQueries({ queryKey: ["businesses"] });
}

/** `own`: a professional adding a service of their own to the salon. */
export function useSaveService(own = false) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: ServiceToSave) =>
      own ? addMyService({ data: input }) : saveService({ data: input }),
    onSuccess: () => invalidateCatalogue(queryClient),
  });
}

/** Shows or hides a service, or a person, at once. */
export function useSetBookable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      businessId: string;
      what: "services" | "staff";
      id: string;
      on: boolean;
    }) => setBookable({ data: input }),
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
