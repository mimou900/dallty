import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";

import { FinishProfile, QuickSignIn } from "@/features/auth/components/quick-sign-in";
import { OtherAccountButton, SignedInAs } from "@/features/auth/components/signed-in-as";
import { chooseAccount, isChosenAccount } from "@/features/auth/chosen-account";
import { useAuth } from "@/features/auth/use-auth";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useTranslation } from "@/lib/i18n/hooks";

export type AccountProfile = { name: string; phone: string; countryCode: string | null };

/**
 * The way into opening or joining a salon. Shows its children once there is an account with a name
 * and a phone number. Someone already signed in as a client is asked first whether this account
 * is the one for the salon, so nobody turns their private account into a salon by accident.
 */
export function AccountGate({
  title,
  next,
  children,
}: {
  title: string;
  /** This page, to come back to after signing in with a password. */
  next: string;
  children: (user: User, profile: AccountProfile) => ReactNode;
}) {
  const { t } = useTranslation("auth");
  const { user, loading, roles, rolesLoading } = useAuth();
  // Whoever signs in on this very page has just picked their account.
  const [pickedHere, setPickedHere] = useState(false);
  useEffect(() => {
    if (!loading && !user) setPickedHere(true);
  }, [loading, user]);
  const [, setKept] = useState(false);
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
  if (!user)
    return (
      <>
        <QuickSignIn title={title} />
        <p className="mt-4 text-center">
          <Link
            to="/business/login"
            search={{ next, password: true }}
            className="inline-flex min-h-11 items-center text-muted-foreground underline underline-offset-4"
          >
            {t("password_link")}
          </Link>
        </p>
      </>
    );
  if (!pickedHere && !isChosenAccount(user.id)) {
    if (rolesLoading) return <div className="h-72 animate-pulse rounded-3xl bg-muted" />;
    if (!roles.some((role) => role !== "client"))
      return (
        <WhichAccount
          user={user}
          onKeep={() => {
            chooseAccount(user.id);
            setKept(true);
          }}
        />
      );
  }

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

function WhichAccount({ user, onKeep }: { user: User; onKeep: () => void }) {
  const { t } = useTranslation("desk");
  return (
    <div className="space-y-5">
      <h1 className="text-balance text-h1">{t("account_title")}</h1>
      <SignedInAs user={user} />
      <p className="text-lg">{t("account_help")}</p>
      <div className="space-y-2">
        <Button variant="lime" size="lg" className="w-full" onClick={onKeep}>
          {t("account_keep")}
        </Button>
        <OtherAccountButton />
      </div>
    </div>
  );
}
