import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Key, Loader, ShieldCheck } from "@/components/icons";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import {
  confirmPasswordChange,
  requestPasswordChange,
} from "@/features/account/api/account.functions";
import { PasswordStrength, isPasswordStrong } from "@/features/auth/components/password-strength";
import { OtpCodeInput } from "@/features/auth/components/otp-code-input";
import { policyForRoles } from "@/features/auth/password-policy";
import { useTranslation } from "@/lib/i18n/hooks";
import { Fold } from "@/features/account/components/fold";
import { useAccountStatus } from "@/features/account/use-account-status";

const inputClass = "field";

export function ChangePassword() {
  const { t: tc } = useTranslation("client");
  const { user, roles } = useAuth();
  const passwordPolicy = policyForRoles(roles);
  const startPasswordChange = useServerFn(requestPasswordChange);
  const finishPasswordChange = useServerFn(confirmPasswordChange);
  // Change password
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [passwordOtpPending, setPasswordOtpPending] = useState(false);
  const [passwordCode, setPasswordCode] = useState("");
  const [recoveryEmailSent, setRecoveryEmailSent] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  async function requestPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!currentPassword) return toast.error(tc("enter_your_current_password"));
    if (!isPasswordStrong(newPassword, passwordPolicy)) {
      return toast.error(tc("new_password_does_not_meet_the"));
    }
    if (newPassword !== confirmNewPassword) return toast.error(tc("passwords_do_not_match"));
    setBusy("password-request");
    try {
      await startPasswordChange({ data: { currentPassword, newPassword } });
      setPasswordOtpPending(true);
      toast.success(tc("code_sent_to_your_email"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("could_not_start_password_change"));
    } finally {
      setBusy(null);
    }
  }
  async function confirmPassword() {
    if (passwordCode.length !== 6) return;
    setBusy("password-confirm");
    try {
      await finishPasswordChange({ data: { code: passwordCode, newPassword } });
      await supabase.auth.signOut({ scope: "others" });
      setPasswordOtpPending(false);
      setPasswordCode("");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmNewPassword("");
      toast.success(tc("password_changed_other_devices_signed_out"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("could_not_verify_code"));
      setPasswordCode("");
    } finally {
      setBusy(null);
    }
  }
  /** Same recovery-link mechanism as the sign-in page's "Forgot password?" — the one
   * path that can set a password with no current password to check, so it doubles as
   * "set up a first password" for an account that has never had one. */
  async function sendPasswordRecoveryEmail() {
    if (!user?.email) return;
    setBusy("password-recovery");
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(user.email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });
      if (error) throw error;
      setRecoveryEmailSent(true);
      toast.success(tc("check_your_email_for_a_secure"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("could_not_send_email"));
    } finally {
      setBusy(null);
    }
  }
  const { hasPassword } = useAccountStatus();

  return (
    <Fold
      icon={Key}

      title={hasPassword ? tc("change_password") : tc("set_a_password")}
    >
      {!user?.email ? (
        <p className="mt-4 text-sm text-muted-foreground">
          {tc("add_and_verify_an_email_address")}
        </p>
      ) : !hasPassword ? (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-muted-foreground">{tc("this_account_has_never_had_a")}</p>
          {recoveryEmailSent ? (
            <p className="flex items-center gap-2 rounded-2xl bg-primary-surface px-4 py-3 text-sm font-semibold text-foreground">
              <ShieldCheck className="size-4 shrink-0" />
              {tc("check")} {user.email} {tc("for_a_link_to_set_your")}
            </p>
          ) : (
            <button
              type="button"
              onClick={sendPasswordRecoveryEmail}
              disabled={busy === "password-recovery"}
              className="press flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
            >
              {busy === "password-recovery" && <Loader className="size-4 animate-spin" />}
              {tc("email_me_a_secure_link")}
            </button>
          )}
        </div>
      ) : passwordOtpPending ? (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-muted-foreground">{tc("enter_the_code_we_sent_to")}</p>
          <OtpCodeInput
            value={passwordCode}
            onChange={setPasswordCode}
            disabled={busy === "password-confirm"}
          />
          <button
            type="button"
            onClick={confirmPassword}
            disabled={busy === "password-confirm" || passwordCode.length !== 6}
            className="press flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
          >
            {busy === "password-confirm" && <Loader className="size-4 animate-spin" />}
            {tc("confirm_password_change")}
          </button>
          <button
            type="button"
            onClick={() => {
              setPasswordOtpPending(false);
              setPasswordCode("");
            }}
            className="min-h-11 w-full text-center text-sm font-semibold text-muted-foreground underline underline-offset-4"
          >
            {tc("cancel")}
          </button>
        </div>
      ) : (
        <form onSubmit={requestPassword} className="mt-4 space-y-3">
          {/* Hidden username helps password managers save the updated credential */}
          <input
            type="email"
            name="username"
            autoComplete="username"
            value={user?.email ?? ""}
            readOnly
            hidden
            aria-hidden
            tabIndex={-1}
          />
          <input
            id="account-current-password"
            name="current-password"
            type="password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            placeholder={tc("current_password")}
            aria-label={tc("current_password")}
            autoComplete="current-password"
            className={inputClass}
          />
          <input
            id="account-new-password"
            name="new-password"
            type="password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder={tc("new_password")}
            aria-label={tc("new_password")}
            autoComplete="new-password"
            className={inputClass}
          />
          <PasswordStrength value={newPassword} policy={passwordPolicy} />
          <input
            id="account-confirm-password"
            name="confirm-new-password"
            type="password"
            value={confirmNewPassword}
            onChange={(e) => setConfirmNewPassword(e.target.value)}
            placeholder={tc("confirm_new_password")}
            aria-label={tc("confirm_new_password")}
            autoComplete="new-password"
            className={inputClass}
          />
          <button
            type="submit"
            disabled={
              busy === "password-request" ||
              !currentPassword ||
              !isPasswordStrong(newPassword, passwordPolicy)
            }
            className="press flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
          >
            {busy === "password-request" ? (
              <Loader className="size-4 animate-spin" />
            ) : (
              <ShieldCheck className="size-4" />
            )}
            {tc("update_password")}
          </button>
          <button
            type="button"
            onClick={sendPasswordRecoveryEmail}
            disabled={busy === "password-recovery"}
            className="min-h-11 w-full text-center text-sm font-semibold text-muted-foreground underline underline-offset-4 disabled:opacity-60"
          >
            {recoveryEmailSent
              ? tc("link_sent_to", { v1: user.email })
              : tc("forgot_your_password")}
          </button>
        </form>
      )}
    </Fold>
  );
}
