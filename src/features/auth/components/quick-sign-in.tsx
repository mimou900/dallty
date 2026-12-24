import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, Loader, Mail } from "@/components/icons";

import { SocialButtons } from "@/features/auth/components/social-buttons";
import { PHONE_SIGN_IN } from "@/features/auth/phone-sign-in";
import { appleName, isPopupBlocked } from "@/features/auth/social/apple";
import { OtpCodeInput } from "@/features/auth/components/otp-code-input";
import { PhoneField, type PhoneFieldValue } from "@/components/shared/phone-field";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { checkEmailDomainAllowed } from "@/features/auth/api/email-trust.functions";
import { checkPhoneHasAccount } from "@/features/account/api/account.functions";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { formatPhoneDisplay, guessCountryCode, isValidNational, toE164 } from "@/lib/phone";
import { getCountryByCode, getDefaultCountry } from "@/lib/reference-data";

type AuthKey = NamespaceKeyMap["auth"];

/** The method on the first screen, next to Google and Apple. */
const FIRST_METHOD = PHONE_SIGN_IN ? "phone" : "email";

/** Supabase refuses a second code within a minute. */
const RESEND_SECONDS = 60;

const dialOf = (v: PhoneFieldValue) =>
  (getCountryByCode(v.countryCode) ?? getDefaultCountry()).calling_code;

/** The database refuses throwaway addresses too; asking first gives a clear message. */
async function isLastingEmail(email: string) {
  return checkEmailDomainAllowed({ data: { email } }).then(
    (answer) => answer.allowed,
    // An address it cannot read, or no answer: let sign-in itself decide.
    () => true,
  );
}

function errorKey(err: unknown, fallback: AuthKey): AuthKey {
  if (isPopupBlocked(err)) return "err_popup";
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

/** The big button: at the bottom of the screen on a page of its own, in place inside a booking. */
function MainAction({ page, children }: { page: boolean; children: ReactNode }) {
  return page ? (
    <ActionBar className="-mx-5 border-t-0 px-5">{children}</ActionBar>
  ) : (
    <div className="space-y-3 pt-6">{children}</div>
  );
}

const FORM = "flex flex-1 flex-col lg:flex-none";

/** The one way into Dallty: one question per screen, phone first once SMS works. A new and a
 *  returning customer do exactly the same thing, so nobody has to choose. */
export function QuickSignIn({
  title,
  page = false,
  top,
  password,
  more,
}: {
  title: string;
  /** Alone on its page, so the button keeps to the bottom. */
  page?: boolean;
  /** Above the title, and under the fields. Gone once the code is asked for. */
  top?: ReactNode;
  /** The link for accounts with a password, on the line above the field. */
  password?: ReactNode;
  more?: ReactNode;
}) {
  const { t } = useTranslation("auth");
  const { t: tc } = useTranslation("common");
  const { lang } = useLocale();
  const [method, setMethod] = useState<"phone" | "email">(FIRST_METHOD);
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
      if (method === "email" && !(await isLastingEmail(email.trim()))) {
        setProblem("err_email_kept");
        return;
      }
      const { error } = await supabase.auth.signInWithOtp(
        method === "phone"
          ? { phone: e164, options: { data: { locale: lang } } }
          : {
              email: email.trim(),
              // Tells the email which language to be in.
              options: {
                data: { locale: lang },
                emailRedirectTo: `${window.location.origin}/?lang=${lang}`,
              },
            },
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

  function restart(next: "phone" | "email" = method) {
    setMethod(next);
    setSent(false);
    setCode("");
    setProblem(null);
  }

  if (sent) {
    return (
      <form
        className={FORM}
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
          {method === "email" && <p className="mt-1 text-muted-foreground">{t("code_spam")}</p>}
        </div>
        <div className="mt-5 space-y-5">
          <OtpCodeInput
            ref={codeInput}
            label={t("code_title")}
            describedBy="code-problem"
            invalid={Boolean(problem)}
            value={code}
            disabled={busy}
            onChange={(next) => {
              setCode(next);
              if (next) setProblem(null);
              // No button to find once all six digits are in.
              if (next.length === 6) void verify(next);
            }}
          />
          <Problem id="code-problem" message={problem} />
        </div>
        <div className="flex flex-col items-center gap-1 pt-3">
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
        <MainAction page={page}>
          <Button type="submit" variant="lime" size="lg" className="w-full" disabled={busy}>
            {busy && <Loader className="animate-spin" />}
            {t("confirm")}
          </Button>
        </MainAction>
      </form>
    );
  }

  return (
    <form
      noValidate={method === "phone"}
      className={FORM}
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      {top}
      {method !== FIRST_METHOD && (
        <button
          type="button"
          onClick={() => restart(FIRST_METHOD)}
          className="-ms-1 inline-flex min-h-11 items-center gap-2 self-start font-semibold"
        >
          <ArrowLeft className="size-5 rtl:rotate-180" />
          {t("continue_with_phone")}
        </button>
      )}
      <h1 className="text-balance text-h1">{title}</h1>
      <div className="mt-4">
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
            <div className="flex min-h-11 items-center justify-between gap-3">
              <label htmlFor="signin-email" className="font-semibold">
                {t("email")}
              </label>
              {password}
            </div>
            <input
              id="signin-email"
              type="email"
              required
              autoFocus={method !== FIRST_METHOD}
              autoComplete="email"
              dir="ltr"
              value={email}
              disabled={busy}
              onChange={(e) => setEmail(e.target.value)}
              className="field h-14 text-lg"
            />
          </div>
        )}
      </div>
      <div className="pt-2">
        <Problem id="send-problem" message={problem} />
      </div>
      {method === "phone" && password}
      <Button type="submit" variant="lime" size="lg" className="mt-2 w-full" disabled={busy}>
        {busy && <Loader className="animate-spin" />}
        {t("continue")}
      </Button>
      {method === FIRST_METHOD && (
        <>
          <div className="my-4 flex items-center gap-3 text-muted-foreground">
            <span className="h-px flex-1 bg-border" />
            {t("or")}
            <span className="h-px flex-1 bg-border" />
          </div>
          <div className="space-y-2.5">
            <SocialButtons
              busy={busy}
              onStart={() => {
                setProblem(null);
                setBusy(true);
              }}
              onError={(error) => {
                // Nothing to say when someone just closes the window.
                setProblem(error ? errorKey(error, "err_oauth") : null);
                setBusy(false);
              }}
            />
            {PHONE_SIGN_IN && (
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
            )}
          </div>
        </>
      )}
      {more}
      <p className="pt-5 text-center text-sm text-muted-foreground">
        {t("agree")}{" "}
        <Link to="/terms" className="underline underline-offset-4">
          {tc("footer_legal_terms")}
        </Link>
        {" · "}
        <Link to="/privacy" className="underline underline-offset-4">
          {tc("footer_legal_privacy")}
        </Link>
      </p>
    </form>
  );
}

/** Asked once, and only for what is missing. Google and Apple usually give the
 *  name; signing in by phone already gives the number. */
export function FinishProfile({
  userId,
  name: knownName,
  needsPhone,
  page = false,
  onDone,
}: {
  userId: string;
  name: string;
  needsPhone: boolean;
  page?: boolean;
  onDone: () => void;
}) {
  const { t } = useTranslation("auth");
  const [name, setName] = useState(() => knownName || appleName());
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
    <form noValidate onSubmit={save} className={FORM}>
      <div className="space-y-5">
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
      </div>
      <MainAction page={page}>
        <Button type="submit" variant="lime" size="lg" className="w-full" disabled={busy}>
          {busy && <Loader className="animate-spin" />}
          {t("continue")}
        </Button>
      </MainAction>
    </form>
  );
}
