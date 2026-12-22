import { useEffect, useRef, useState, type FormEvent } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import type { User } from "@supabase/supabase-js";
import { useServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { toast } from "sonner";
import { ArrowLeft, Loader2 } from "lucide-react";

import wordmarkUrl from "@/assets/dallty-wordmark.webp";
import { LanguageSwitcher } from "@/components/dallty/language-switcher";
import { PropImage } from "@/components/dallty/prop-image";
import { FinishProfile, QuickSignIn } from "@/components/dallty/quick-sign-in";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/lib/friendly-error";
import { useTranslation } from "@/lib/i18n/hooks";
import { saveNextPath, takeNextPath } from "@/lib/next-path";
import { checkLoginOtpRequired, requestOtp } from "@/lib/otp.functions";
import { resolveLandingForSession } from "@/lib/post-login";
import { isOtpPending, setOtpPending } from "@/lib/session";

const searchSchema = z.object({
  next: z.string().optional(),
  // Deep-link support for the post-booking "Log In" / "Create Account" prompts. "signup" now
  // only affects copy (the flow itself is identical either way — see "continue" below).
  mode: z.enum(["signin", "signup"]).optional(),
  email: z.string().trim().max(255).optional(),
});

export const Route = createFileRoute("/auth")({
  validateSearch: searchSchema,
  head: () => ({
    meta: [
      { title: "Sign in to Dallty" },
      {
        name: "description",
        content:
          "Continue with your phone, email, Google or Apple account to book with Dallty in seconds.",
      },
      { property: "og:title", content: "Sign in to Dallty" },
      { property: "og:description", content: "Book salons, barbers, nails and spa in seconds." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AuthPage,
});

function safeNext(next?: string) {
  if (!next || !next.startsWith("/") || next.startsWith("//")) return null;
  return next;
}

/** Sign in or join: the same page and the same steps. Passwords stay available
 *  for salon accounts that were created with one. */
function AuthPage() {
  const { next, email: emailParam } = Route.useSearch();
  const { t } = useTranslation("auth");
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [withPassword, setWithPassword] = useState(Boolean(emailParam));
  const [missing, setMissing] = useState<{ name: string; phone: boolean } | null>(null);
  const destination = safeNext(next);

  async function goHome() {
    const saved = takeNextPath();
    navigate({ to: destination ?? saved ?? (await resolveLandingForSession()), replace: true });
  }

  // However the session arrived (code, Google, Apple), it lands here once.
  const routed = useRef(false);
  // A password session may owe a second step: nobody moves on until that is known.
  const checkingPassword = useRef(false);
  async function proceed(who: User) {
    if (routed.current || checkingPassword.current || isOtpPending(who.id)) return;
    routed.current = true;
    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name, phone")
      .eq("id", who.id)
      .maybeSingle();
    if (!profile?.full_name?.trim() || !profile.phone?.trim()) {
      setMissing({
        name: profile?.full_name || (who.user_metadata?.full_name as string) || "",
        phone: !profile?.phone?.trim(),
      });
      return;
    }
    await goHome();
  }
  useEffect(() => {
    if (!loading && user) void proceed(user);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-2">
      <div className="hidden place-items-center bg-pink-soft lg:grid">
        <PropImage name="celebrate" eager className="size-[min(30rem,70%)]" />
      </div>
      <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pb-10 pt-4">
        <div className="flex items-center justify-between">
          <Link to="/" className="flex min-h-11 items-center">
            <img src={wordmarkUrl} alt="Dallty" className="h-8 w-auto object-contain" />
          </Link>
          <LanguageSwitcher variant="icon" />
        </div>
        <div className="pt-10 lg:my-auto lg:pt-0">
          {user && missing ? (
            <FinishProfile
              userId={user.id}
              name={missing.name}
              needsPhone={missing.phone}
              onDone={() => void goHome()}
            />
          ) : withPassword ? (
            <PasswordSignIn
              initialEmail={emailParam ?? ""}
              destination={destination}
              onBack={() => setWithPassword(false)}
              onChecking={(checking) => {
                checkingPassword.current = checking;
              }}
              onSignedIn={(who) => void proceed(who)}
            />
          ) : (
            <>
              <QuickSignIn
                title={t("signin_title")}
                oauthReturnTo="/auth"
                beforeOAuth={() => destination && saveNextPath(destination)}
              />
              {!user && (
                <p className="mt-4 text-center">
                  <button
                    type="button"
                    onClick={() => setWithPassword(true)}
                    className="min-h-11 text-muted-foreground underline underline-offset-4"
                  >
                    {t("password_link")}
                  </button>
                </p>
              )}
            </>
          )}
        </div>
      </main>
    </div>
  );
}

function PasswordSignIn({
  initialEmail,
  destination,
  onBack,
  onChecking,
  onSignedIn,
}: {
  initialEmail: string;
  destination: string | null;
  onBack: () => void;
  onChecking: (checking: boolean) => void;
  onSignedIn: (user: User) => void;
}) {
  const { t } = useTranslation("auth");
  const { t: tc } = useTranslation("client");
  const navigate = useNavigate();
  const checkOtpRequired = useServerFn(checkLoginOtpRequired);
  const sendLoginOtp = useServerFn(requestOtp);
  const [email, setEmail] = useState(initialEmail);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const address = email.trim();

  async function submit(e: FormEvent) {
    e.preventDefault();
    setProblem(null);
    setBusy(true);
    onChecking(true);
    try {
      const { data: throttle } = await supabase.rpc("check_login_throttle", {
        _email: address,
      });
      const throttleRow = Array.isArray(throttle) ? throttle[0] : undefined;
      if (throttleRow?.throttled) {
        const minutes = Math.ceil(throttleRow.retry_after_seconds / 60);
        setProblem(
          tc("too_many_attempts_try_again_in", { v1: minutes, v2: minutes === 1 ? "" : "s" }),
        );
        return;
      }

      const { data: signInData, error } = await supabase.auth.signInWithPassword({
        email: address,
        password: password,
      });
      if (error) {
        await supabase.rpc("record_login_attempt", { _email: address });
        setProblem(t("err_password"));
        return;
      }

      const { required } = await checkOtpRequired();
      if (required && signInData.user) {
        setOtpPending(signInData.user.id);
        const sent = await sendLoginOtp({ data: { purpose: "login_step_up" } });
        navigate({
          to: "/verify-otp",
          search: {
            next: destination ?? undefined,
            expiryMinutes: sent.expiryMinutes,
            cooldownSeconds: sent.cooldownSeconds,
          },
          replace: true,
        });
        return;
      }

      onChecking(false);
      if (signInData.user) onSignedIn(signInData.user);
    } catch (err) {
      setProblem(friendlyError(err, t("err_send")));
    } finally {
      onChecking(false);
      setBusy(false);
    }
  }

  async function forgot() {
    if (!address) {
      setProblem(t("enter_email"));
      return;
    }
    setBusy(true);
    const { error } = await supabase.auth.resetPasswordForEmail(address, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setBusy(false);
    if (error) setProblem(friendlyError(error, t("err_send")));
    else toast.success(t("reset_sent"));
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <button
        type="button"
        onClick={onBack}
        className="-ms-1 inline-flex min-h-11 items-center gap-2 font-semibold"
      >
        <ArrowLeft className="size-5 rtl:rotate-180" />
        {t("continue_with_phone")}
      </button>
      <h1 className="text-h1">{t("sign_in")}</h1>
      <div>
        <label htmlFor="email" className="mb-2 block font-semibold">
          {t("email")}
        </label>
        <input
          id="email"
          type="email"
          name="username"
          required
          dir="ltr"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className="field h-14 text-lg"
        />
      </div>
      <div>
        <label htmlFor="password" className="mb-2 block font-semibold">
          {t("password")}
        </label>
        <input
          id="password"
          type="password"
          name="password"
          required
          dir="ltr"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className="field h-14 text-lg"
        />
      </div>
      <p role="alert" className="font-semibold text-destructive empty:hidden">
        {problem}
      </p>
      <Button type="submit" variant="lime" size="lg" className="w-full" disabled={busy}>
        {busy && <Loader2 className="animate-spin" />}
        {t("sign_in")}
      </Button>
      <p className="text-center">
        <button
          type="button"
          disabled={busy}
          onClick={() => void forgot()}
          className="min-h-11 font-semibold underline underline-offset-4"
        >
          {t("forgot")}
        </button>
      </p>
    </form>
  );
}
