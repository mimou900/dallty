import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { BadgeCheck, Loader, Phone } from "@/components/icons";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/features/auth/use-auth";
import { checkPhoneHasAccount, notifyPhoneChanged } from "@/features/account/api/account.functions";
import { PHONE_SIGN_IN } from "@/features/auth/phone-sign-in";
import { requestOtp, verifyOtp } from "@/features/auth/api/otp.functions";
import { OtpCodeInput } from "@/features/auth/components/otp-code-input";
import { IconTile } from "@/components/shared/tiles";
import { PhoneField } from "@/components/shared/phone-field";
import { formatPhoneDisplay, isValidNational, splitE164, toE164 } from "@/lib/phone";
import { getCountryByCode, getDefaultCountry } from "@/lib/reference-data";
import { useTranslation } from "@/lib/i18n/hooks";
import { useAccountStatus } from "@/features/account/use-account-status";

export function PhoneStatus() {
  const { t: tc } = useTranslation("client");
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const checkPhone = useServerFn(checkPhoneHasAccount);
  const announcePhoneChanged = useServerFn(notifyPhoneChanged);
  // Change phone — "idle" shows the current status; changing an already-verified number
  // gates through "email-otp" first (proves account ownership via a channel that's never the
  // number being replaced, so a lost/inaccessible old phone is never the thing blocking a
  // legitimate change); adding a first number, or (re-)verifying one already on file (e.g.
  // saved unverified from a booking), skips straight to "phone-otp" — nothing to protect yet.
  const [phoneStep, setPhoneStep] = useState<"idle" | "email-otp" | "phone-input" | "phone-otp">(
    "idle",
  );
  const [phoneEmailCode, setPhoneEmailCode] = useState("");
  const [phoneField, setPhoneField] = useState(() => splitE164(""));
  const dial = (getCountryByCode(phoneField.countryCode) ?? getDefaultCountry()).calling_code;
  const phone = toE164(dial, phoneField.national);
  const [otp, setOtp] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  /** Entry point from the "idle" card. Changing an already-verified number is gated by an
   * email OTP first; adding a first number, or (re-)verifying one already saved (e.g. from a
   * booking) but never confirmed, has nothing to protect yet and skips straight to typing/
   * confirming the number itself. */
  function startPhoneChange() {
    if (phoneVerified) {
      void requestPhoneEmailOtp();
    } else {
      setPhoneField(splitE164(savedPhone));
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
      setPhoneField(splitE164(""));
      setPhoneStep("phone-input");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("could_not_verify_code"));
      setPhoneEmailCode("");
    } finally {
      setBusy(null);
    }
  }
  async function sendPhoneCode() {
    if (!isValidNational(dial, phoneField.national)) {
      return toast.error(tc("phone_invalid"));
    }
    setBusy("phone");
    try {
      if (phone !== user?.phone) {
        const { exists } = await checkPhone({ data: { phone: phone } });
        if (exists) throw new Error(tc("phone_taken"));
      }

      const { error } = await supabase.auth.updateUser({ phone: phone });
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
        phone: phone,
        token: otp.trim(),
        type: "phone_change",
      });
      if (error) throw error;
      await supabase.from("profiles").update({ phone: phone }).eq("id", user!.id);
      queryClient.invalidateQueries({ queryKey: ["profile"] });
      announcePhoneChanged({ data: { newPhone: phone } }).catch(() => {});
      setPhoneStep("idle");
      setOtp("");
      toast.success(tc("phone_verified"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : tc("could_not_verify_code"));
    } finally {
      setBusy(null);
    }
  }
  const { phoneVerified, savedPhone } = useAccountStatus();

  // Without SMS a number can only be shown, not added or verified here.
  if (!PHONE_SIGN_IN && !savedPhone) return null;

  return (
    <div className="rounded-2xl bg-muted/60 p-4">
      <div className="flex items-center gap-3">
        <IconTile icon={phoneVerified ? BadgeCheck : Phone} active={phoneVerified} />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{tc("phone")}</p>
          <p className="text-sm text-muted-foreground">
            {savedPhone ? (
              <bdi dir="ltr">{formatPhoneDisplay(savedPhone)}</bdi>
            ) : (
              tc("add_a_number_for_sms_alerts")
            )}{" "}
            {PHONE_SIGN_IN && savedPhone && !phoneVerified && tc("not_verified_yet")}
          </p>
        </div>
      </div>

      {PHONE_SIGN_IN && phoneStep === "idle" && (
        <button
          type="button"
          onClick={startPhoneChange}
          disabled={busy === "phone-email"}
          className="press mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
        >
          {busy === "phone-email" && <Loader className="size-4 animate-spin" />}
          {!savedPhone
            ? tc("add_phone_number")
            : phoneVerified
              ? tc("change_number")
              : tc("verify_this_number")}
        </button>
      )}

      {phoneStep === "email-otp" && (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-muted-foreground">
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
            {busy === "phone-email" && <Loader className="size-4 animate-spin" />}
            {tc("verify_code")}
          </button>
          <button
            type="button"
            onClick={() => {
              setPhoneStep("idle");
              setPhoneEmailCode("");
            }}
            className="press min-h-11 w-full text-center text-sm font-semibold text-muted-foreground"
          >
            {tc("cancel")}
          </button>
        </div>
      )}

      {phoneStep === "phone-input" && (
        <div className="mt-3 space-y-2">
          <PhoneField
            id="account-phone"
            label={tc("phone_number")}
            value={phoneField}
            onChange={setPhoneField}
            disabled={busy === "phone"}
          />
          <button
            type="button"
            onClick={sendPhoneCode}
            disabled={busy === "phone"}
            className="press flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
          >
            {busy === "phone" && <Loader className="size-4 animate-spin" />}
            {tc("send_verification_code")}
          </button>
          <button
            type="button"
            onClick={() => setPhoneStep("idle")}
            className="press min-h-11 w-full text-center text-sm font-semibold text-muted-foreground"
          >
            {tc("cancel")}
          </button>
        </div>
      )}

      {phoneStep === "phone-otp" && (
        <div className="mt-3 space-y-2">
          <p className="text-sm text-muted-foreground" dir="ltr">
            {tc("code_sent_by_sms_to", { v1: phone })}
          </p>
          <OtpCodeInput value={otp} onChange={setOtp} disabled={busy === "phone"} />
          <button
            type="button"
            onClick={verifyPhoneCode}
            disabled={busy === "phone" || otp.length !== 6}
            className="press flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60"
          >
            {busy === "phone" && <Loader className="size-4 animate-spin" />}
            {tc("verify_code")}
          </button>
          <button
            type="button"
            onClick={() => {
              setPhoneStep("phone-input");
              setOtp("");
            }}
            className="press min-h-11 w-full text-center text-sm font-semibold text-muted-foreground"
          >
            {tc("back")}
          </button>
        </div>
      )}
    </div>
  );
}
