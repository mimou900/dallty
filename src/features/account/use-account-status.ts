import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";

/** What this account has on file, and which parts of it are proven. */
export function useAccountStatus() {
  const { user } = useAuth();
  // Shares profile.tsx's exact query key/shape -- React Query serves this from the same
  // cache, no extra fetch. Needed because a phone added during the booking flow's inline
  // "Your Info" step is written straight to profiles.phone (never through
  // supabase.auth.updateUser), so it exists in the profile before auth.users/`user.phone`
  // ever knows about it -- without this, a number saved that way would be invisible here.
  const profileQuery = useQuery({
    queryKey: ["profile", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user!.id)
        .single();
      if (error) throw error;
      return data;
    },
  });
  const savedPhone = profileQuery.data?.phone || user?.phone || "";
  const emailVerified = Boolean(user?.email_confirmed_at);
  // Verified only when the auth-confirmed number is the SAME one currently saved on the
  // profile -- a number written by the booking flow (or any other direct profile update)
  // never went through OTP, so it must show as unverified even if some other, now-stale
  // number was verified in the past.
  const phoneVerified =
    Boolean(user?.phone_confirmed_at) && Boolean(savedPhone) && user?.phone === savedPhone;
  const providers = (user?.app_metadata?.providers as string[] | undefined) ?? [];
  // auth.users.encrypted_password is non-null even for phone/email-OTP-only accounts
  // (confirmed empirically — Supabase writes a placeholder hash regardless), so it can't
  // tell us whether this person ever actually chose a password. password_set_at is our
  // own signal, set the moment either password-setting path succeeds.
  const hasPassword = Boolean(profileQuery.data?.password_set_at);

  return { profileQuery, savedPhone, emailVerified, phoneVerified, providers, hasPassword };
}
