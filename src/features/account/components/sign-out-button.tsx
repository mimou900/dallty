import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { Loader, LogOut } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useTranslation } from "@/lib/i18n/hooks";

/** Last thing on the profile page, where people look for it. Signs out this device only. */
export function SignOutButton() {
  const { t: tc } = useTranslation("client");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);

  async function signOut() {
    setBusy(true);
    await queryClient.cancelQueries();
    const { error } = await supabase.auth.signOut({ scope: "local" });
    if (error) {
      setBusy(false);
      toast.error(tc("could_not_sign_out"));
      return;
    }
    queryClient.clear();
    void navigate({ to: "/", replace: true });
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      disabled={busy}
      onClick={() => void signOut()}
      className="w-full text-destructive"
    >
      {busy ? <Loader className="animate-spin" /> : <LogOut />}
      {tc("sign_out")}
    </Button>
  );
}
