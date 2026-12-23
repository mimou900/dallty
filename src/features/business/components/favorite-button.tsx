import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Heart, Loader } from "@/components/icons";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import { useTranslation } from "@/lib/i18n/hooks";

export type FavoriteKind = "business" | "staff" | "service";

export function useFavorites(kind?: FavoriteKind) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["favorites", user?.id, kind ?? "all"],
    enabled: Boolean(user),
    queryFn: async () => {
      let query = supabase.from("favorites").select("*").eq("user_id", user!.id);
      if (kind) query = query.eq("kind", kind);
      const { data, error } = await query.order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
  });
}

export function FavoriteButton({
  kind,
  targetId,
  label,
  className = "",
}: {
  kind: FavoriteKind;
  targetId: string;
  label: string;
  className?: string;
}) {
  const { user } = useAuth();
  const { t } = useTranslation("marketplace");
  const queryClient = useQueryClient();
  const favorites = useFavorites(kind);
  const existing = favorites.data?.find((f) => f.target_id === targetId) ?? null;

  const toggle = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error(t("favorite_sign_in"));
      if (existing) {
        const { error } = await supabase.from("favorites").delete().eq("id", existing.id);
        if (error) throw error;
        return false;
      }
      const { error } = await supabase
        .from("favorites")
        .insert({ user_id: user.id, kind, target_id: targetId });
      if (error) throw error;
      return true;
    },
    onSuccess: (added) => {
      queryClient.invalidateQueries({ queryKey: ["favorites"] });
      toast.success(
        added ? t("favorite_saved", { name: label }) : t("favorite_removed", { name: label }),
      );
    },
    onError: (error) => toast.error(user && error ? t("favorite_error") : error.message),
  });

  const active = Boolean(existing);

  return (
    <button
      type="button"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggle.mutate();
      }}
      disabled={toggle.isPending}
      aria-pressed={active}
      aria-busy={toggle.isPending}
      aria-label={
        active
          ? t("favorite_remove_aria", { name: label })
          : t("favorite_add_aria", { name: label })
      }
      className={`grid size-11 shrink-0 place-items-center rounded-full bg-card/90 text-foreground transition-colors hover:bg-card disabled:opacity-60 ${className}`}
    >
      {toggle.isPending ? (
        <Loader className="size-5 animate-spin text-foreground" />
      ) : (
        <Heart
          weight={active ? "fill" : "regular"}
          className={`size-5.5 ${active ? "text-[#ff385c]" : ""}`}
        />
      )}
    </button>
  );
}
