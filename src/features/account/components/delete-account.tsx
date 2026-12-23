import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader, Trash } from "@/components/icons";
import { supabase } from "@/integrations/supabase/client";
import { deleteMyAccount } from "@/features/account/api/account.functions";
import { useTranslation } from "@/lib/i18n/hooks";
import { Fold } from "@/features/account/components/fold";

const inputClass = "field";

export function DeleteAccount() {
  const { t: tc } = useTranslation("client");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const removeAccount = useServerFn(deleteMyAccount);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState("");
  async function handleDelete() {
    if (confirmDelete.trim().toUpperCase() !== "DELETE") {
      return toast.error(tc("type_delete_to_confirm"));
    }
    setBusy("delete");
    try {
      await removeAccount({ data: undefined });
      await queryClient.cancelQueries();
      queryClient.clear();
      await supabase.auth.signOut();
      toast.success(tc("your_account_has_been_deleted"));
      navigate({ to: "/", replace: true });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("could_not_delete_the_account"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <Fold icon={Trash} title={tc("delete_account")}>
      <p className="mt-3 text-sm text-muted-foreground">
        {tc("this_permanently_removes_your_profile_bookings")}
      </p>
      <input
        value={confirmDelete}
        onChange={(e) => setConfirmDelete(e.target.value)}
        placeholder={tc("type_delete_to_confirm")}
        aria-label={tc("type_delete_to_confirm")}
        className={`${inputClass} mt-3 border-destructive/30 focus:border-destructive/50`}
      />
      <button
        type="button"
        onClick={handleDelete}
        disabled={busy === "delete"}
        className="press mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-destructive text-sm font-bold text-destructive-foreground disabled:opacity-60"
      >
        {busy === "delete" && <Loader className="size-4 animate-spin" />}
        {tc("delete_my_account")}
      </button>
    </Fold>
  );
}
