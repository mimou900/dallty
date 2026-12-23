import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader, LogOut, Devices } from "@/components/icons";
import { supabase } from "@/integrations/supabase/client";
import { useTranslation } from "@/lib/i18n/hooks";
import { Fold } from "@/features/account/components/fold";
import { useAccountStatus } from "@/features/account/use-account-status";

export function Sessions() {
  const { t: tc } = useTranslation("client");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState<string | null>(null);
  async function signOutEverywhere() {
    setBusy("sessions");
    try {
      await queryClient.cancelQueries();
      queryClient.clear();
      const { error } = await supabase.auth.signOut({ scope: "global" });
      if (error) throw error;
      toast.success(tc("signed_out_on_every_device"));
      navigate({ to: "/auth", search: { next: undefined }, replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("could_not_sign_out"));
    } finally {
      setBusy(null);
    }
  }
  async function signOutHere() {
    await queryClient.cancelQueries();
    queryClient.clear();
    await supabase.auth.signOut();
    navigate({ to: "/auth", search: { next: undefined }, replace: true });
  }
  const { providers } = useAccountStatus();

  return (
    <Fold icon={Devices} title={tc("sessions_devices")}>
      <div className="mt-4 flex items-start gap-3 rounded-2xl bg-muted/60 p-4">
        <div className="min-w-0">
          <p className="font-semibold">{tc("this_device")}</p>
          <p className="text-sm text-muted-foreground">
            {tc("signed_in_sessions_refresh_automatically_and", {
              v1: providers.length ? ` via ${providers.join(", ")}` : "",
            })}
          </p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
        <button
          type="button"
          onClick={signOutHere}
          className="press flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-border text-sm font-bold"
        >
          <LogOut className="size-4" />
          {tc("sign_out_here")}
        </button>
        <button
          type="button"
          onClick={signOutEverywhere}
          disabled={busy === "sessions"}
          className="press flex min-h-11 items-center justify-center gap-2 rounded-2xl bg-secondary text-sm font-bold disabled:opacity-60"
        >
          {busy === "sessions" && <Loader className="size-4 animate-spin" />}
          {tc("sign_out_all_devices")}
        </button>
      </div>
    </Fold>
  );
}
