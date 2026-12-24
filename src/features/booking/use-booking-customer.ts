import { useQuery } from "@tanstack/react-query";

import { useAuth } from "@/features/auth/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { isRealNumber } from "@/lib/phone";

/** Who is booking, and what is still missing from their profile. */
export function useBookingCustomer() {
  const { user, loading: authLoading } = useAuth();

  const profileQuery = useQuery({
    queryKey: ["booking-profile", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, phone, country_code")
        .eq("id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const known = Boolean(user) && profileQuery.isSuccess;
  // The salon has to be able to call. Email, Google and Apple accounts start without a number.
  const needsPhone = known && !isRealNumber(profileQuery.data?.phone ?? "");
  const needsName = known && !profileQuery.data?.full_name?.trim();

  return {
    profileQuery,
    needsPhone,
    identityLoading: authLoading || (Boolean(user) && profileQuery.isLoading),
    identityComplete: known && !needsPhone && !needsName,
  };
}

export type BookingCustomer = ReturnType<typeof useBookingCustomer>;
