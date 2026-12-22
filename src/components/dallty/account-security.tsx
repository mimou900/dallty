import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import {
  BadgeCheck,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  MonitorSmartphone,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import {
  checkPhoneHasAccount,
  confirmEmailChange,
  confirmPasswordChange,
  deleteMyAccount,
  notifyPhoneChanged,
  requestEmailChange,
  requestPasswordChange,
  verifyOldEmailForChange,
} from "@/lib/account.functions";
import { requestOtp, verifyOtp } from "@/lib/otp.functions";
import { PasswordStrength, isPasswordStrong } from "@/components/dallty/password-strength";
import { OtpCodeInput } from "@/components/dallty/otp-code-input";
import { policyForRoles } from "@/lib/password-policy";
import { isValidE164 } from "@/lib/phone";
import { useTranslation } from "@/lib/i18n/hooks";

const inputClass = "field";

/**
 * Security & account controls rendered inline on the profile page so the
 * customer has a single place for everything about their account.
 */
export function AccountSecurity() {
  const { t: tc } = useTranslation("client");
  const { user, roles } = useAuth();
  const passwordPolicy = policyForRoles(roles);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const removeAccount = useServerFn(deleteMyAccount);
  const startEmailChange = useServerFn(requestEmailChange);
  const verifyOldEmail = useServerFn(verifyOldEmailForChange);
  const finishEmailChange = useServerFn(confirmEmailChange);
  const startPasswordChange = useServerFn(requestPasswordChange);
  const finishPasswordChange = useServerFn(confirmPasswordChange);
  const checkPhone = useServerFn(checkPhoneHasAccount);
  const announcePhoneChanged = useServerFn(notifyPhoneChanged);

  // Change email — three steps: enter new address, verify the OLD address
  // owns this change, then verify the NEW address before applying it.
  const [newEmail, setNewEmail] = useState("");
  const [emailStep, setEmailStep] = useState<"idle" | "verify-old" | "verify-new">("idle");
  const [emailCode, setEmailCode] = useState("");

  // Add a first email — phone-only accounts have no old address to prove ownership of,
  // so this is Supabase's own native email-confirmation link, not the OTP-code system
  // above (which the change-email flow uses to prove the *old* address first).
  const [addEmailStep, setAddEmailStep] = useState<"idle" | "input" | "sent">("idle");
  const [addEmailValue, setAddEmailValue] = useState("");

  // Change password
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [passwordOtpPending, setPasswordOtpPending] = useState(false);
  const [passwordCode, setPasswordCode] = useState("");
  const [recoveryEmailSent, setRecoveryEmailSent] = useState(false);

  // Change phone — "idle" shows the current status; changing an already-verified number
  // gates through "email-otp" first (proves account ownership via a channel that's never the
  // number being replaced, so a lost/inaccessible old phone is never the thing blocking a
  // legitimate change); adding a first number, or (re-)verifying one already on file (e.g.
  // saved unverified from a booking), skips straight to "phone-otp" — nothing to protect yet.
  const [phoneStep, setPhoneStep] = useState<"idle" | "email-otp" | "phone-input" | "phone-otp">(
    "idle",
  );
  const [phoneEmailCode, setPhoneEmailCode] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");

  const [busy, setBusy] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState("");

  // Shares profile.tsx's exact query key/shape -- React Query serves this from the same
  // cache, no extra fetch. Needed because a phone added during the booking flow's inline
  // "Your Info" step is written straight to profiles.phone (never through
  // supabase.auth.updateUser), so it exists in the profile before auth.users/`user.phone`
  // ever knows about it -- without this, a number saved that way would be invisible here.
  const profileQuery = useQuery({
    queryKey: ["profile", user?.id],
    enabled: Boolean(user),
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", user!.id)
        .single();
      if (error) throw error;
      return data;
    },
  });
  const savedPhone = profileQuery.data?.phone || user?.phone || "";
  const emailVerified = Boolean(user?.email_confirmed_at);
  // Verified only when the auth-confirmed number is the SAME one currently saved on the
  // profile -- a number written by the booking flow (or any other direct profile update)
  // never went through OTP, so it must show as unverified even if some other, now-stale
  // number was verified in the past.
  const phoneVerified =
    Boolean(user?.phone_confirmed_at) && Boolean(savedPhone) && user?.phone === savedPhone;
  const providers = (user?.app_metadata?.providers as string[] | undefined) ?? [];
  // auth.users.encrypted_password is non-null even for phone/email-OTP-only accounts
  // (confirmed empirically — Supabase writes a placeholder hash regardless), so it can't
  // tell us whether this person ever actually chose a password. password_set_at is our
  // own signal, set the moment either password-setting path succeeds.
  const hasPassword = Boolean(profileQuery.data?.password_set_at);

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

  /** Entry point from the "idle" card. Changing an already-verified number is gated by an
   * email OTP first; adding a first number, or (re-)verifying one already saved (e.g. from a
   * booking) but never confirmed, has nothing to protect yet and skips straight to typing/
   * confirming the number itself. */
  function startPhoneChange() {
    if (phoneVerified) {
      void requestPhoneEmailOtp();
    } else {
      setPhone(savedPhone);
      setPhoneStep("phone-input");
    }
  }

  async function requestPhoneEmailOtp() {
    setBusy("phone-email");
    try {
      await requestOtp({ data: { purpose: "change_phone" } });
      setPhoneStep("email-otp");
      toast.success(tc("code_sent_to_your_email"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("could_not_send_code"));
    } finally {
      setBusy(null);
    }
  }

  async function verifyPhoneEmailOtp() {
    if (phoneEmailCode.length !== 6) return;
    setBusy("phone-email");
    try {
      await verifyOtp({ data: { purpose: "change_phone", code: phoneEmailCode } });
      setPhoneEmailCode("");
      setPhone("");
      setPhoneStep("phone-input");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("could_not_verify_code"));
      setPhoneEmailCode("");
    } finally {
      setBusy(null);
    }
  }

  async function sendPhoneCode() {
    if (!isValidE164(phone.trim())) {
      return toast.error(tc("use_international_format_eg_9715xxxxxxx"));
    }
    setBusy("phone");
    try {
      if (phone.trim() !== user?.phone) {
        const { exists } = await checkPhone({ data: { phone: phone.trim() } });
        if (exists) throw new Error("This phone number is already registered to another account");
      }

      const { error } = await supabase.auth.updateUser({ phone: phone.trim() });
      if (error) throw error;
      setPhoneStep("phone-otp");
      toast.success(tc("verification_code_sent_by_sms"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("could_not_send_code"));
    } finally {
      setBusy(null);
    }
  }

  async function verifyPhoneCode() {
    setBusy("phone");
    try {
      const { error } = await supabase.auth.verifyOtp({
        phone: phone.trim(),
        token: otp.trim(),
        type: "phone_change",
      });
      if (error) throw error;
      await supabase.from("profiles").update({ phone: phone.trim() }).eq("id", user!.id);
      queryClient.invalidateQueries({ queryKey: ["profile"] });
      announcePhoneChanged({ data: { newPhone: phone.trim() } }).catch(() => {});
      setPhoneStep("idle");
      setOtp("");
      toast.success(tc("phone_verified"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("could_not_verify_code"));
    } finally {
      setBusy(null);
    }
  }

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
    <div className="space-y-5">
      {/* Verification status */}
      <section className="rounded-4xl border border-border/60 bg-card p-5 shadow-elevation-low sm:p-6">
        <h2 className="text-sm font-semibold text-muted-foreground">{tc("verification")}</h2>
        <div className="mt-4 space-y-3">
          <div className="rounded-2xl bg-muted/60 p-4">
            <div className="flex items-center gap-3">
              {emailVerified ? (
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-surface text-foreground">
                  <BadgeCheck className="size-5" />
                </span>
              ) : (
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-warning/15 text-warning">
                  <ShieldAlert className="size-5" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold">
                  {user?.email || (addEmailStep === "sent" ? addEmailValue : tc("no_email"))}
                </p>
                <p className="text-xs text-muted-foreground">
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
                  className="press shrink-0 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground"
                >
                  {tc("add_email")}
                </button>
              )}
              {!emailVerified && user?.email && (
                <button
                  type="button"
                  onClick={resendEmailVerification}
                  disabled={busy === "verify-email"}
                  className="press shrink-0 rounded-xl bg-primary px-3 py-2 text-xs font-bold text-primary-foreground disabled:opacity-60"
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
                  {busy === "add-email" ? <Loader2 className="size-4 animate-spin" /> : tc("send")}
                </button>
              </form>
            )}
          </div>

          <div className="rounded-2xl bg-muted/60 p-4">
            <div className="flex items-center gap-3">
              {phoneVerified ? (
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-surface text-foreground">
                  <BadgeCheck className="size-5" />
                </span>
              ) : (
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-warning/15 text-warning">
                  <ShieldAlert className="size-5" />
                </span>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">{tc("phone")}</p>
                <p className="text-xs text-muted-foreground" dir="ltr">
                  {savedPhone ? savedPhone : tc("add_a_number_for_sms_alerts")}
                  {savedPhone && !phoneVerified && tc("not_verified_yet")}
                </p>
              </div>
            </div>

            {phoneStep === "idle" && (
              <button
                type="button"
                onClick={startPhoneChange}
                disabled={busy === "phone-email"}
                className="press mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
              >
                {busy === "phone-email" && <Loader2 className="size-4 animate-spin" />}
                {!savedPhone
                  ? tc("add_phone_number")
                  : phoneVerified
                    ? tc("change_number")
                    : tc("verify_this_number")}
              </button>
            )}

            {phoneStep === "email-otp" && (
              <div className="mt-3 space-y-2">
                <p className="text-xs text-muted-foreground">
                  {tc("for_your_security_changing_a_verified", { v1: user?.email ?? "" })}
                </p>
                <OtpCodeInput
                  value={phoneEmailCode}
                  onChange={setPhoneEmailCode}
                  disabled={busy === "phone-email"}
                />
                <button
                  type="button"
                  onClick={verifyPhoneEmailOtp}
                  disabled={busy === "phone-email" || phoneEmailCode.length !== 6}
                  className="press flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
                >
                  {busy === "phone-email" && <Loader2 className="size-4 animate-spin" />}
                  {tc("verify_code")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPhoneStep("idle");
                    setPhoneEmailCode("");
                  }}
                  className="press w-full text-center text-xs font-semibold text-muted-foreground"
                >
                  {tc("cancel")}
                </button>
              </div>
            )}

            {phoneStep === "phone-input" && (
              <div className="mt-3 space-y-2">
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+9715xxxxxxx"
                  aria-label={tc("phone_number")}
                  disabled={busy === "phone"}
                  className={`${inputClass} disabled:opacity-60`}
                />
                <button
                  type="button"
                  onClick={sendPhoneCode}
                  disabled={busy === "phone"}
                  className="press flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
                >
                  {busy === "phone" && <Loader2 className="size-4 animate-spin" />}
                  {tc("send_verification_code")}
                </button>
                <button
                  type="button"
                  onClick={() => setPhoneStep("idle")}
                  className="press w-full text-center text-xs font-semibold text-muted-foreground"
                >
                  {tc("cancel")}
                </button>
              </div>
            )}

            {phoneStep === "phone-otp" && (
              <div className="mt-3 space-y-2">
                <p className="text-xs text-muted-foreground" dir="ltr">
                  {tc("code_sent_by_sms_to", { v1: phone })}
                </p>
                <OtpCodeInput value={otp} onChange={setOtp} disabled={busy === "phone"} />
                <button
                  type="button"
                  onClick={verifyPhoneCode}
                  disabled={busy === "phone" || otp.length !== 6}
                  className="press flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
                >
                  {busy === "phone" && <Loader2 className="size-4 animate-spin" />}
                  {tc("verify_code")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPhoneStep("phone-input");
                    setOtp("");
                  }}
                  className="press w-full text-center text-xs font-semibold text-muted-foreground"
                >
                  {tc("back")}
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Change email */}
      <section className="rounded-4xl border border-border/60 bg-card p-5 shadow-elevation-low sm:p-6">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <Mail className="size-4" /> {tc("change_email")}
        </h2>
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
              {busy === "email-request" && <Loader2 className="size-4 animate-spin" />}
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
              {busy === "email-verify-old" && <Loader2 className="size-4 animate-spin" />}
              {tc("verify")}
            </button>
            <button
              type="button"
              onClick={() => {
                setEmailStep("idle");
                setEmailCode("");
              }}
              className="w-full text-center text-sm font-semibold text-muted-foreground underline underline-offset-4"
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
              {busy === "email-confirm" && <Loader2 className="size-4 animate-spin" />}
              {tc("confirm_new_email")}
            </button>
            <button
              type="button"
              onClick={() => {
                setEmailStep("idle");
                setEmailCode("");
                setNewEmail("");
              }}
              className="w-full text-center text-sm font-semibold text-muted-foreground underline underline-offset-4"
            >
              {tc("start_over")}
            </button>
          </div>
        )}
      </section>

      {/* Password */}
      <section className="rounded-4xl border border-border/60 bg-card p-5 shadow-elevation-low sm:p-6">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
          <KeyRound className="size-4" />
          {hasPassword ? tc("change_password") : tc("set_a_password")}
        </h2>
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
                {busy === "password-recovery" && <Loader2 className="size-4 animate-spin" />}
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
              {busy === "password-confirm" && <Loader2 className="size-4 animate-spin" />}
              {tc("confirm_password_change")}
            </button>
            <button
              type="button"
              onClick={() => {
                setPasswordOtpPending(false);
                setPasswordCode("");
              }}
              className="w-full text-center text-sm font-semibold text-muted-foreground underline underline-offset-4"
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
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <ShieldCheck className="size-4" />
              )}
              {tc("update_password")}
            </button>
            <button
              type="button"
              onClick={sendPasswordRecoveryEmail}
              disabled={busy === "password-recovery"}
              className="w-full text-center text-xs font-semibold text-muted-foreground underline underline-offset-4 disabled:opacity-60"
            >
              {recoveryEmailSent
                ? tc("link_sent_to", { v1: user.email })
                : tc("forgot_your_password")}
            </button>
          </form>
        )}
      </section>

      {/* Sessions and devices */}
      <section className="rounded-4xl border border-border/60 bg-card p-5 shadow-elevation-low sm:p-6">
        <h2 className="text-sm font-semibold text-muted-foreground">{tc("sessions_devices")}</h2>
        <div className="mt-4 flex items-start gap-3 rounded-2xl bg-muted/60 p-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-full bg-primary-surface text-foreground">
            <MonitorSmartphone className="size-5" />
          </span>
          <div className="min-w-0">
            <p className="text-sm font-bold">{tc("this_device")}</p>
            <p className="text-xs text-muted-foreground">
              {tc("signed_in_sessions_refresh_automatically_and", {
                v1: providers.length ? ` via ${providers.join(", ")}` : "",
              })}
            </p>
          </div>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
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
            {busy === "sessions" && <Loader2 className="size-4 animate-spin" />}
            {tc("sign_out_all_devices")}
          </button>
        </div>
      </section>

      {/* Danger zone */}
      <section className="rounded-4xl border border-destructive/30 bg-destructive/5 p-5 sm:p-6">
        <h2 className="flex items-center gap-2 text-sm font-semibold text-destructive">
          <span className="grid size-8 shrink-0 place-items-center rounded-full bg-destructive/10">
            <Trash2 className="size-4" />
          </span>
          {tc("delete_account")}
        </h2>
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
          {busy === "delete" && <Loader2 className="size-4 animate-spin" />}
          {tc("delete_my_account")}
        </button>
      </section>
    </div>
  );
}
