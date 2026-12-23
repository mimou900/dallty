import { useState } from "react";
import { toast } from "sonner";
import { BadgeCheck, Loader, Mail } from "@/components/icons";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import { IconTile } from "@/components/shared/tiles";
import { useTranslation } from "@/lib/i18n/hooks";
import { useAccountStatus } from "@/features/account/use-account-status";

const inputClass = "field";

export function EmailStatus() {
  const { t: tc } = useTranslation("client");
  const { user } = useAuth();
  // Add a first email — phone-only accounts have no old address to prove ownership of,
  // so this is Supabase's own native email-confirmation link, not the OTP-code system
  // above (which the change-email flow uses to prove the *old* address first).
  const [addEmailStep, setAddEmailStep] = useState<"idle" | "input" | "sent">("idle");
  const [addEmailValue, setAddEmailValue] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  async function resendEmailVerification() {
    if (!user?.email) return;
    setBusy("verify-email");
    try {
      const { error } = await supabase.auth.resend({
        type: "signup",
        email: user.email,
        options: { emailRedirectTo: window.location.origin },
      });
      if (error) throw error;
      toast.success(tc("verification_email_sent"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("could_not_send_email"));
    } finally {
      setBusy(null);
    }
  }
  async function submitAddEmail(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = addEmailValue.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      return toast.error(tc("enter_a_valid_email_address"));
    }
    setBusy("add-email");
    try {
      const { error } = await supabase.auth.updateUser({ email: trimmed });
      if (error) throw error;
      setAddEmailStep("sent");
      toast.success(tc("check_your_inbox_to_confirm_this"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("could_not_add_email"));
    } finally {
      setBusy(null);
    }
  }
  const { emailVerified } = useAccountStatus();

  return (
    <div className="rounded-2xl bg-muted/60 p-4">
      <div className="flex items-center gap-3">
        <IconTile icon={emailVerified ? BadgeCheck : Mail} active={emailVerified} />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">
            {user?.email || (addEmailStep === "sent" ? addEmailValue : tc("no_email"))}
          </p>
          <p className="text-sm text-muted-foreground">
            {user?.email
              ? emailVerified
                ? tc("email_verified")
                : tc("email_not_verified_yet")
              : addEmailStep === "sent"
                ? tc("check_your_inbox_to_confirm")
                : tc("add_an_email_for_account_recovery")}
          </p>
        </div>
        {!user?.email && addEmailStep === "idle" && (
          <button
            type="button"
            onClick={() => setAddEmailStep("input")}
            className="press min-h-11 shrink-0 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground"
          >
            {tc("add_email")}
          </button>
        )}
        {!emailVerified && user?.email && (
          <button
            type="button"
            onClick={resendEmailVerification}
            disabled={busy === "verify-email"}
            className="press min-h-11 shrink-0 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-60"
          >
            {tc("resend")}
          </button>
        )}
      </div>
      {!user?.email && addEmailStep === "input" && (
        <form onSubmit={submitAddEmail} className="mt-3 flex gap-2">
          <input
            type="email"
            value={addEmailValue}
            onChange={(e) => setAddEmailValue(e.target.value)}
            placeholder="you@example.com"
            aria-label={tc("email_address")}
            autoComplete="email"
            autoFocus
            className={`${inputClass} flex-1`}
          />
          <button
            type="submit"
            disabled={busy === "add-email"}
            className="press shrink-0 rounded-2xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-60"
          >
            {busy === "add-email" ? <Loader className="size-4 animate-spin" /> : tc("send")}
          </button>
        </form>
      )}
    </div>
  );
}
