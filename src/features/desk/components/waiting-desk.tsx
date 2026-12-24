import { useEffect } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Loader, Plus } from "@/components/icons";

import { JoinRequests } from "@/features/desk/components/join-requests";
import type { useMyJoinRequests } from "@/features/desk/queries/staff";
import { PropImage } from "@/components/shared/prop-image";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import { useTranslation } from "@/lib/i18n/hooks";

type Requests = NonNullable<ReturnType<typeof useMyJoinRequests>["data"]>;

/** All a professional sees before a salon has accepted them. It opens by itself after a yes. */
export function WaitingDesk({ requests }: { requests: Requests }) {
  const { t } = useTranslation("desk");
  const { user } = useAuth();
  const accepted = useQuery({
    queryKey: ["accepted-yet", user?.id],
    enabled: Boolean(user),
    refetchInterval: 20_000,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("staff")
        .select("id")
        .eq("user_id", user!.id)
        .limit(1);
      if (error) throw error;
      return data.length > 0;
    },
  });
  useEffect(() => {
    // A full load, so the new access is known.
    if (accepted.data) window.location.assign("/admin/my-appointments");
  }, [accepted.data]);

  return (
    <div className="mx-auto flex max-w-xl flex-col items-center text-center">
      <PropImage name="waiting" eager className="size-44" />
      <h1 className="mt-3 text-balance text-h1">{t("wait_title")}</h1>
      <p className="mt-2 text-balance text-lg">{t("wait_sub")}</p>
      <JoinRequests requests={requests} className="mt-6 w-full text-start" />
      <div className="mt-6 grid w-full gap-3">
        <Button
          variant="lime"
          size="lg"
          disabled={accepted.isFetching}
          onClick={() => void accepted.refetch()}
        >
          {accepted.isFetching && <Loader className="animate-spin" />}
          {t("join_check")}
        </Button>
        <Button variant="outline" size="lg" asChild>
          <Link to="/staff/signup">
            <Plus /> {t("join_another")}
          </Link>
        </Button>
      </div>
    </div>
  );
}
