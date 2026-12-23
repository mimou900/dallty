import { useEffect } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { ListState } from "@/features/desk/components/form-parts";
import { useAuth } from "@/features/auth/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { useDeskDate } from "@/features/desk/desk-date";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_authenticated/admin/notifications")({
  head: () => ({ meta: [{ title: "Dallty Business" }] }),
  component: NotificationsPage,
});

/** Everything that happened, newest first. Opening the page is reading it. */
function NotificationsPage() {
  const { user } = useAuth();
  const { t } = useTranslation("desk");
  const show = useDeskDate();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const list = useQuery({
    queryKey: ["admin-notifications", user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notifications")
        .select("id, title, body, read_at, created_at, deep_link")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data;
    },
  });
  const rows = list.data ?? [];
  const hasNew = rows.some((n) => !n.read_at);

  // The new ones keep their colour while the page is open; only the bell is cleared.
  useEffect(() => {
    if (!hasNew || !user) return;
    void supabase
      .from("notifications")
      .update({ read_at: new Date().toISOString() })
      .eq("user_id", user.id)
      .is("read_at", null)
      .then(() => queryClient.invalidateQueries({ queryKey: ["notifications"] }));
  }, [hasNew, user, queryClient]);

  if (!rows.length) return <ListState query={list} empty={t("alerts_empty")} prop="no-alerts" />;

  return (
    <ul className="mx-auto max-w-2xl space-y-3">
      {rows.map((n) => {
        const inside = (
          <>
            <span className="block text-lg font-semibold">{n.title}</span>
            <span className="block">{n.body}</span>
            <span className="mt-1 block text-muted-foreground">
              {show.shortDay(n.created_at)} · {show.time(n.created_at)}
            </span>
          </>
        );
        const look = cn(
          "block w-full rounded-3xl border p-4 text-start",
          n.read_at ? "bg-card" : "border-primary bg-primary-surface",
        );
        return (
          <li key={n.id}>
            {n.deep_link?.startsWith("/") ? (
              <button
                type="button"
                onClick={() => void navigate({ to: n.deep_link! })}
                className={cn("press", look)}
              >
                {inside}
              </button>
            ) : (
              <div className={look}>{inside}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
