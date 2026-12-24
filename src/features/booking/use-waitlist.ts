import { useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import { useTranslation } from "@/lib/i18n/hooks";
import { ANY_SPECIALIST } from "@/features/booking/any-specialist";
import type { BookingSelection } from "@/features/booking/use-booking-selection";
import type { BusinessProfile } from "@/features/business/use-business-profile";

/**
 * Joining the waitlist when a day is full.
 */
export function useWaitlist({
  staffId: chosen,
  eligibleStaff,
  serviceId,
  day,
  step,
  branchId,
  business,
}: Pick<BookingSelection, "staffId" | "serviceId" | "day" | "step"> &
  Pick<BusinessProfile, "branchId" | "business"> & { eligibleStaff: { id: string }[] }) {
  // A waiting place belongs to one person's day, so "any professional" waits with the first.
  const staffId = chosen === ANY_SPECIALIST ? (eligibleStaff[0]?.id ?? null) : chosen;
  const { user } = useAuth();
  const { t: tc } = useTranslation("client");
  const queryClient = useQueryClient();

  const waitlistQuery = useQuery({
    queryKey: ["waitlist", user?.id, staffId, serviceId, day],
    enabled: Boolean(user && staffId && serviceId && step >= 3),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("waitlist_entries")
        .select("*")
        .eq("customer_id", user!.id)
        .eq("staff_id", staffId!)
        .eq("service_id", serviceId!)
        .eq("day", day)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const waitlistEntry = waitlistQuery.data ?? null;

  const [autoBook, setAutoBook] = useState(true);

  const [requireConfirmation, setRequireConfirmation] = useState(true);

  const joinWaitlist = useMutation({
    mutationFn: async () => {
      if (!user || !serviceId || !staffId) throw new Error(tc("pick_service_and_person"));
      if (!branchId) throw new Error(tc("pick_service_and_person"));
      const { error } = await supabase.from("waitlist_entries").insert({
        customer_id: user.id,
        business_id: business!.id,
        branch_id: branchId,
        service_id: serviceId,
        staff_id: staffId,
        day,
        auto_book: autoBook,
        require_confirmation: requireConfirmation,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["waitlist"] });
      toast.success(
        autoBook
          ? requireConfirmation
            ? tc("youre_on_the_waitlist_well_hold")
            : tc("youre_on_the_waitlist_a_freed")
          : tc("youre_on_the_waitlist_well_alert"),
      );
    },
    onError: (error) =>
      toast.error(error instanceof Error ? error.message : tc("could_not_join_the_waitlist")),
  });

  return {
    waitlistEntry,
    autoBook,
    setAutoBook,
    requireConfirmation,
    setRequireConfirmation,
    joinWaitlist,
  };
}

export type BookingWaitlist = ReturnType<typeof useWaitlist>;
