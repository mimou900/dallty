import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";

import { FinishProfile, QuickSignIn } from "@/features/auth/components/quick-sign-in";
import { useAuth } from "@/features/auth/use-auth";
import { supabase } from "@/integrations/supabase/client";

export type AccountProfile = { name: string; phone: string; countryCode: string | null };

/** Shows its children once there is an account with a name and a phone number. */
export function AccountGate({
  title,
  returnTo,
  children,
}: {
  title: string;
  returnTo: string;
  children: (user: User, profile: AccountProfile) => ReactNode;
}) {
  const { user, loading } = useAuth();
  const profile = useQuery({
    queryKey: ["account-gate", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("full_name, phone, country_code")
        .eq("id", user!.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  if (loading || (user && profile.isLoading))
    return <div className="h-72 animate-pulse rounded-3xl bg-muted" />;
  if (!user) return <QuickSignIn title={title} oauthReturnTo={returnTo} />;

  const name = profile.data?.full_name?.trim();
  const phone = profile.data?.phone?.trim();
  if (!name || !phone)
    return (
      <FinishProfile
        userId={user.id}
        name={name || (user.user_metadata?.full_name as string) || ""}
        needsPhone={!phone}
        onDone={() => void profile.refetch()}
      />
    );
  return children(user, { name, phone, countryCode: profile.data?.country_code ?? null });
}
