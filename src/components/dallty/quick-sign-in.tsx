import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Loader2, Mail } from "lucide-react";

import { AppleLogo, GoogleLogo } from "@/components/dallty/brand-icons";
import { PhoneField, type PhoneFieldValue } from "@/components/dallty/phone-field";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { checkPhoneHasAccount } from "@/lib/account.functions";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { formatPhoneDisplay, guessCountryCode, isValidNational, toE164 } from "@/lib/phone";
import { getCountryByCode, getDefaultCountry } from "@/lib/reference-data";

type AuthKey = NamespaceKeyMap["auth"];

/** Supabase refuses a second code within a minute. */
const RESEND_SECONDS = 60;

const dialOf = (v: PhoneFieldValue) =>
  (getCountryByCode(v.countryCode) ?? getDefaultCountry()).calling_code;

function errorKey(err: unknown, fallback: AuthKey): AuthKey {
  const text = (err instanceof Error ? err.message : String(err)).toLowerCase();
  if (/rate limit|too many|security purposes/.test(text)) return "err_too_many";
  if (/fetch|network/.test(text)) return "err_offline";
  return fallback;
}

function Problem({ id, message }: { id: string; message: AuthKey | null }) {
  const { t } = useTranslation("auth");
  return (
    <p id={id} role="alert" className="font-semibold text-destructive empty:hidden">
      {message && t(message)}
    </p>
  );
}

/** The one way into Dallty: phone first, one question per screen. A new and a
 *  returning customer do exactly the same thing, so nobody has to choose. */
export function QuickSignIn({
  title,
  oauthReturnTo,
  beforeOAuth,
}: {
  title: string;
  /** Path Google and Apple bring people back to. */
  oauthReturnTo: string;
  beforeOAuth?: () => void;
}) {
  const { t } = useTranslation("auth");
  const [method, setMethod] = useState<"phone" | "email">("phone");
  const [phone, setPhone] = useState<PhoneFieldValue>(() => ({
    countryCode: guessCountryCode(),
    national: "",
  }));
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<AuthKey | null>(null);
  const [wait, setWait] = useState(0);
  const codeInput = useRef<HTMLInputElement>(null);

  const e164 = toE164(dialOf(phone), phone.national);

  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);

  useEffect(() => {
    if (sent) codeInput.current?.focus();
  }, [sent]);

  async function send() {
    if (method === "phone" && !isValidNational(dialOf(phone), phone.national)) {
      setProblem("err_phone");
      return;
    }
    setProblem(null);
    setBusy(true);
    try {
      const { error } = await supabase.auth.signInWithOtp(
        method === "phone" ? { phone: e164 } : { email: email.trim() },
      );
      if (error) throw error;
      setCode("");
      setSent(true);
      setWait(RESEND_SECONDS);
    } catch (err) {
      setProblem(errorKey(err, "err_send"));
    } finally {
      setBusy(false);
    }
  }

  async function verify(token: string) {
    if (token.length < 6) {
      setProblem("err_code");
      return;
    }
    setProblem(null);
    setBusy(true);
    try {
      const { error } = await supabase.auth.verifyOtp(
        method === "phone"
          ? { phone: e164, token, type: "sms" }
          : { email: email.trim(), token, type: "email" },
      );
      // Success needs nothing here: the app hears about the new session and
      // whoever shows this panel moves on. Stay busy until then.
      if (error) throw error;
    } catch (err) {
      setProblem(errorKey(err, "err_code"));
      setCode("");
      setBusy(false);
      requestAnimationFrame(() => codeInput.current?.focus());
    }
  }

  async function oauth(provider: "google" | "apple") {
    setProblem(null);
    setBusy(true);
    beforeOAuth?.();
    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: { redirectTo: window.location.origin + oauthReturnTo },
    });
    // On success the browser is already leaving.
    if (error) {
      setProblem(errorKey(error, "err_oauth"));
      setBusy(false);
    }
  }

  function restart(next: "phone" | "email" = method) {
    setMethod(next);
    setSent(false);
    setCode("");
    setProblem(null);
  }

  if (sent) {
    return (
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          void verify(code);
        }}
      >
        <div>
          <h1 className="text-h1">{t("code_title")}</h1>
          <p className="mt-2 text-lg">
            {t("code_sent_to")}{" "}
            <bdi dir="ltr" className="font-semibold">
              {method === "phone" ? formatPhoneDisplay(e164) : email.trim()}
            </bdi>
          </p>
        </div>
        <input
          ref={codeInput}
          dir="ltr"
          aria-label={t("code_title")}
          aria-describedby="code-problem"
          aria-invalid={Boolean(problem)}
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={10}
          placeholder="••••••"
          value={code}
          disabled={busy}
          onChange={(e) => {
            const next = e.target.value.replace(/\D/g, "");
            setCode(next);
            // SMS codes have six digits: no button to find once they are in.
            if (method === "phone" && next.length === 6) void verify(next);
          }}
          className="field h-18 text-center text-3xl font-semibold tracking-[0.35em]"
        />
        <Problem id="code-problem" message={problem} />
        <Button type="submit" variant="lime" size="lg" className="w-full" disabled={busy}>
          {busy && <Loader2 className="animate-spin" />}
          {t("confirm")}
        </Button>
        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            disabled={busy || wait > 0}
            onClick={() => void send()}
            className="min-h-11 font-semibold underline underline-offset-4 disabled:text-muted-foreground disabled:no-underline"
          >
            {wait > 0 ? t("resend_in", { v1: wait }) : t("resend")}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => restart()}
            className="min-h-11 font-semibold underline underline-offset-4"
          >
            {t(method === "phone" ? "use_different_number" : "use_different_email")}
          </button>
        </div>
      </form>
    );
  }

  return (
    <div>
      <form
        noValidate={method === "phone"}
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        {method === "email" && (
          <button
            type="button"
            onClick={() => restart("phone")}
            className="-ms-1 inline-flex min-h-11 items-center gap-2 font-semibold"
          >
            <ArrowLeft className="size-5 rtl:rotate-180" />
            {t("continue_with_phone")}
          </button>
        )}
        <h1 className="text-balance text-h1">{title}</h1>
        {method === "phone" ? (
          <PhoneField
            id="signin-phone"
            large
            value={phone}
            onChange={(next) => {
              setPhone(next);
              setProblem(null);
            }}
            label={t("phone")}
            hint={t("phone_hint")}
            disabled={busy}
          />
        ) : (
          <div>
            <label htmlFor="signin-email" className="mb-2 block font-semibold">
              {t("email")}
            </label>
            <input
              id="signin-email"
              type="email"
              required
              autoFocus
              autoComplete="email"
              dir="ltr"
              value={email}
              disabled={busy}
              onChange={(e) => setEmail(e.target.value)}
              className="field h-14 text-lg"
            />
          </div>
        )}
        <Problem id="send-problem" message={problem} />
        <Button type="submit" variant="lime" size="lg" className="w-full" disabled={busy}>
          {busy && <Loader2 className="animate-spin" />}
          {t("get_code")}
        </Button>
      </form>

      {method === "phone" && (
        <>
          <div className="my-6 flex items-center gap-3 text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            {t("or")}
            <span className="h-px flex-1 bg-border" />
          </div>
          <div className="space-y-2.5">
            <Button
              variant="outline"
              size="lg"
              className="w-full [&_svg]:size-5"
              disabled={busy}
              onClick={() => void oauth("google")}
            >
              <GoogleLogo />
              {t("google")}
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="w-full [&_svg]:size-5"
              disabled={busy}
              onClick={() => void oauth("apple")}
            >
              <AppleLogo />
              {t("apple")}
            </Button>
            <Button
              variant="outline"
              size="lg"
              className="w-full [&_svg]:size-5"
              disabled={busy}
              onClick={() => restart("email")}
            >
              <Mail />
              {t("continue_with_email")}
            </Button>
          </div>
        </>
      )}
    </div>
  );
}

/** Asked once, and only for what is missing. Google and Apple usually give the
 *  name; signing in by phone already gives the number. */
export function FinishProfile({
  userId,
  name: knownName,
  needsPhone,
  onDone,
}: {
  userId: string;
  name: string;
  needsPhone: boolean;
  onDone: () => void;
}) {
  const { t } = useTranslation("auth");
  const [name, setName] = useState(knownName);
  const [phone, setPhone] = useState<PhoneFieldValue>(() => ({
    countryCode: guessCountryCode(),
    national: "",
  }));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<AuthKey | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setProblem("err_name");
    if (needsPhone && !isValidNational(dialOf(phone), phone.national)) {
      return setProblem("err_phone");
    }
    setProblem(null);
    setBusy(true);
    try {
      const e164 = toE164(dialOf(phone), phone.national);
      if (needsPhone && (await checkPhoneHasAccount({ data: { phone: e164 } })).exists) {
        setProblem("err_phone_taken");
        setBusy(false);
        return;
      }
      const { error } = await supabase
        .from("profiles")
        .update({
          full_name: name.trim(),
          ...(needsPhone && { phone: e164, country_code: phone.countryCode }),
        })
        .eq("id", userId);
      if (error) throw error;
      onDone();
    } catch (err) {
      setProblem(errorKey(err, "err_save"));
      setBusy(false);
    }
  }

  return (
    <form noValidate onSubmit={save} className="space-y-5">
      <h1 className="text-balance text-h1">{t(needsPhone ? "finish_title" : "name_title")}</h1>
      <div>
        <label htmlFor="finish-name" className="mb-2 block font-semibold">
          {t("full_name")}
        </label>
        <input
          id="finish-name"
          autoFocus={!knownName}
          autoComplete="name"
          maxLength={100}
          value={name}
          disabled={busy}
          onChange={(e) => setName(e.target.value)}
          className="field h-14 text-lg"
        />
      </div>
      {needsPhone && (
        <PhoneField
          id="finish-phone"
          large
          value={phone}
          onChange={setPhone}
          label={t("phone")}
          hint={t("phone_why")}
          disabled={busy}
        />
      )}
      <Problem id="finish-problem" message={problem} />
      <Button type="submit" variant="lime" size="lg" className="w-full" disabled={busy}>
        {busy && <Loader2 className="animate-spin" />}
        {t("continue")}
      </Button>
    </form>
  );
}
