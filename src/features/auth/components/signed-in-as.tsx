import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { User } from "@supabase/supabase-js";

import { Loader } from "@/components/icons";
import { Avatar } from "@/components/shared/tiles";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useTranslation } from "@/lib/i18n/hooks";
import { formatPhoneDisplay } from "@/lib/phone";

/** Which account this is, before doing something for a salon with it. */
export function SignedInAs({ user }: { user: User }) {
  const { t } = useTranslation("desk");
  const name = ((user.user_metadata?.full_name as string) ?? "").trim();
  const contact = user.email || (user.phone ? formatPhoneDisplay(`+${user.phone}`) : "");
  return (
    <div className="flex items-center gap-3 rounded-3xl border bg-card p-4">
      <Avatar name={name || contact || "?"} className="size-12 text-xl" />
      <div className="min-w-0">
        <p className="text-muted-foreground">{t("account_me")}</p>
        {name && <p className="truncate font-semibold">{name}</p>}
        <p className="truncate font-semibold">
          <bdi dir="ltr">{contact}</bdi>
        </p>
      </div>
    </div>
  );
}

/** Signs out on this device only, so another account can be used. */
export function OtherAccountButton({ onSignedOut }: { onSignedOut?: () => void }) {
  const { t } = useTranslation("desk");
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      className="w-full"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await queryClient.cancelQueries();
        await supabase.auth.signOut({ scope: "local" });
        queryClient.clear();
        setBusy(false);
        onSignedOut?.();
      }}
    >
      {busy && <Loader className="animate-spin" />}
      {t("account_other")}
    </Button>
  );
}
