import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Loader, Mail } from "@/components/icons";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import {
  confirmEmailChange,
  requestEmailChange,
  verifyOldEmailForChange,
} from "@/features/account/api/account.functions";
import { OtpCodeInput } from "@/features/auth/components/otp-code-input";
import { useTranslation } from "@/lib/i18n/hooks";
import { Fold } from "@/features/account/components/fold";

const inputClass = "field";

export function ChangeEmail() {
  const { t: tc } = useTranslation("client");
  const { user } = useAuth();
  const startEmailChange = useServerFn(requestEmailChange);
  const verifyOldEmail = useServerFn(verifyOldEmailForChange);
  const finishEmailChange = useServerFn(confirmEmailChange);
  // Change email — three steps: enter new address, verify the OLD address
  // owns this change, then verify the NEW address before applying it.
  const [newEmail, setNewEmail] = useState("");
  const [emailStep, setEmailStep] = useState<"idle" | "verify-old" | "verify-new">("idle");
  const [emailCode, setEmailCode] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  async function requestEmail(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newEmail.trim().toLowerCase();
    if (!trimmed || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      return toast.error(tc("enter_a_valid_email_address"));
    }
    setBusy("email-request");
    try {
      await startEmailChange({ data: { newEmail: trimmed } });
      setEmailStep("verify-old");
      toast.success(tc("code_sent_to_your_current_email"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("could_not_start_email_change"));
    } finally {
      setBusy(null);
    }
  }
  async function verifyOld() {
    if (emailCode.length !== 6) return;
    setBusy("email-verify-old");
    try {
      await verifyOldEmail({ data: { code: emailCode } });
      setEmailStep("verify-new");
      setEmailCode("");
      toast.success(tc("code_sent_to_your_new_email"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("could_not_verify_code"));
      setEmailCode("");
    } finally {
      setBusy(null);
    }
  }
  async function confirmEmail() {
    if (emailCode.length !== 6) return;
    setBusy("email-confirm");
    try {
      await finishEmailChange({ data: { code: emailCode } });
      await supabase.auth.refreshSession();
      setEmailStep("idle");
      setEmailCode("");
      setNewEmail("");
      toast.success(tc("email_address_updated"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("could_not_verify_code"));
      setEmailCode("");
    } finally {
      setBusy(null);
    }
  }

  return (
    <Fold icon={Mail} title={tc("change_email")}>
      {emailStep === "idle" && (
        <form onSubmit={requestEmail} className="mt-4 space-y-3">
          <input
            type="email"
            value={newEmail}
            onChange={(e) => setNewEmail(e.target.value)}
            placeholder={tc("new_email_address")}
            aria-label={tc("new_email_address")}
            autoComplete="email"
            className={inputClass}
          />
          <button
            type="submit"
            disabled={busy === "email-request"}
            className="press flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
          >
            {busy === "email-request" && <Loader className="size-4 animate-spin" />}
            {tc("send_confirmation_code")}
          </button>
        </form>
      )}

      {emailStep === "verify-old" && (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-muted-foreground">
            {tc("first_confirm_its_you_enter_the")}{" "}
            <span className="font-semibold">{user?.email}</span>.
          </p>
          <OtpCodeInput
            value={emailCode}
            onChange={setEmailCode}
            disabled={busy === "email-verify-old"}
          />
          <button
            type="button"
            onClick={verifyOld}
            disabled={busy === "email-verify-old" || emailCode.length !== 6}
            className="press flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
          >
            {busy === "email-verify-old" && <Loader className="size-4 animate-spin" />}
            {tc("verify")}
          </button>
          <button
            type="button"
            onClick={() => {
              setEmailStep("idle");
              setEmailCode("");
            }}
            className="min-h-11 w-full text-center text-sm font-semibold text-muted-foreground underline underline-offset-4"
          >
            {tc("cancel")}
          </button>
        </div>
      )}

      {emailStep === "verify-new" && (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-muted-foreground">
            {tc("now_enter_the_code_we_sent")} <span className="font-semibold">{newEmail}</span>.
          </p>
          <OtpCodeInput
            value={emailCode}
            onChange={setEmailCode}
            disabled={busy === "email-confirm"}
          />
          <button
            type="button"
            onClick={confirmEmail}
            disabled={busy === "email-confirm" || emailCode.length !== 6}
            className="press flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
          >
            {busy === "email-confirm" && <Loader className="size-4 animate-spin" />}
            {tc("confirm_new_email")}
          </button>
          <button
            type="button"
            onClick={() => {
              setEmailStep("idle");
              setEmailCode("");
              setNewEmail("");
            }}
            className="min-h-11 w-full text-center text-sm font-semibold text-muted-foreground underline underline-offset-4"
          >
            {tc("start_over")}
          </button>
        </div>
      )}
    </Fold>
  );
}
