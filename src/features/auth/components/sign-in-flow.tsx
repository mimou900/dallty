import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import type { User as Account } from "@supabase/supabase-js";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { ArrowLeft, Loader, Store, User } from "@/components/icons";

import { FinishProfile, QuickSignIn } from "@/features/auth/components/quick-sign-in";
import { ActionBar } from "@/components/ui/action-bar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { friendlyError } from "@/features/auth/friendly-error";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";
import { isSafePath } from "@/features/auth/next-path";
import { checkLoginOtpRequired, requestOtp } from "@/features/auth/api/otp.functions";
import { AREA_HOME, landingInArea, type Area } from "@/features/auth/post-login";
import { chooseAccount } from "@/features/auth/chosen-account";
import { isOtpPending, setOtpPending } from "@/features/auth/session";

/**
 * Sign in or join: the same steps for everyone. The page it is on decides where people arrive:
 * clients in their bookings, salons in their work space. Passwords stay available for salon
 * accounts that were created with one.
 */
export function SignInFlow({
  area,
  title,
  next,
  email: emailParam,
  withPassword: startWithPassword = Boolean(emailParam),
  children,
}: {
  area: Area;
  title: string;
  next?: string;
  email?: string;
  withPassword?: boolean;
  /** Under the fields of the first screen. */
  children?: ReactNode;
}) {
  const { t } = useTranslation("auth");
  const navigate = useNavigate();
  const { user, loading } = useAuth();
  const [withPassword, setWithPassword] = useState(startWithPassword);
  const [missing, setMissing] = useState<{ name: string; phone: boolean } | null>(null);
  const destination = isSafePath(next) ? next : null;

  async function goHome(who: Account) {
    // Signing in on the salon page already answers "which account is for the salon?".
    if (area === "business") chooseAccount(who.id);
    navigate({ to: destination ?? (await landingInArea(area, who.id)), replace: true });
  }

  // However the session arrived (code, Google, Apple), it lands here once.
  const routed = useRef(false);
  // A password session may owe a second step: nobody moves on until that is known.
  const checkingPassword = useRef(false);
  async function proceed(who: Account) {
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
    await goHome(who);
  }
  useEffect(() => {
    if (!loading && user) void proceed(user);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, user]);

  return (
    <>
      {user && missing ? (
        <FinishProfile
          userId={user.id}
          name={missing.name}
          needsPhone={missing.phone}
          page
          onDone={() => void goHome(user)}
        />
      ) : withPassword ? (
        <PasswordSignIn
          initialEmail={emailParam ?? ""}
          destination={destination ?? AREA_HOME[area]}
          onBack={() => setWithPassword(false)}
          onChecking={(checking) => {
            checkingPassword.current = checking;
          }}
          onSignedIn={(who) => void proceed(who)}
        />
      ) : (
        <QuickSignIn
          page
          title={title}
          top={<WhoSwitch area={area} />}
          password={
            <button
              type="button"
              onClick={() => setWithPassword(true)}
              className="min-h-11 text-muted-foreground underline underline-offset-4"
            >
              {t("password_link")}
            </button>
          }
          more={children}
        />
      )}
    </>
  );
}

/** Two doors, one look: clients on one side, salons and professionals on the other. */
function WhoSwitch({ area }: { area: Area }) {
  const { t } = useTranslation("auth");
  const doors = [
    { area: "client", to: "/auth", label: "door_client", icon: User },
    { area: "business", to: "/business/login", label: "door_salon", icon: Store },
  ] as const;
  return (
    <nav
      aria-label={t("signin_title")}
      className="mb-5 grid grid-cols-2 gap-1 rounded-2xl bg-secondary p-1"
    >
      {doors.map((door) => (
        <Link
          key={door.area}
          to={door.to}
          replace
          aria-current={door.area === area ? "page" : undefined}
          className={cn(
            "flex min-h-12 items-center justify-center gap-2 rounded-xl px-2 text-center font-semibold leading-tight",
            door.area === area && "bg-background shadow-elevation-low",
          )}
        >
          <door.icon aria-hidden className="size-5 shrink-0" />
          {t(door.label)}
        </Link>
      ))}
    </nav>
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
  destination: string;
  onBack: () => void;
  onChecking: (checking: boolean) => void;
  onSignedIn: (user: Account) => void;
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
            next: destination,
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
    <form onSubmit={submit} className="flex flex-1 flex-col gap-4 lg:flex-none">
      <button
        type="button"
        onClick={onBack}
        className="-ms-1 inline-flex min-h-11 items-center gap-2 self-start font-semibold"
      >
        <ArrowLeft className="size-5 rtl:rotate-180" />
        {tc("back")}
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
      <ActionBar className="-mx-5 border-t-0 px-5">
        <Button type="submit" variant="lime" size="lg" className="w-full" disabled={busy}>
          {busy && <Loader className="animate-spin" />}
          {t("sign_in")}
        </Button>
      </ActionBar>
    </form>
  );
}
