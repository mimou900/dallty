import { useEffect, useState } from "react";

import { AppleLogo, GoogleLogo } from "@/components/shared/brand-icons";
import { Button } from "@/components/ui/button";
import { isAppleCancel, prepareApple } from "@/features/auth/social/apple";
import { signInWithGoogle } from "@/features/auth/social/google";
import { APPLE_SERVICES_ID } from "@/features/auth/social/providers";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";

const SOCIAL_BUTTON = "w-full bg-white text-black [&_svg]:size-5";

type Props = {
  busy: boolean;
  onStart: () => void;
  onError: (error: unknown) => void;
};

/** Google and Apple, the same shape as the email button. If Apple cannot load, it is not shown. */
export function SocialButtons(props: Props) {
  return (
    <>
      {APPLE_SERVICES_ID && <AppleButton {...props} />}
      <GoogleButton {...props} />
    </>
  );
}

function GoogleButton({ busy, onStart, onError }: Props) {
  const { t } = useTranslation("auth");
  const { lang } = useLocale();
  return (
    // Google's rules: their logo in its own colours, on white, with their words.
    <Button
      variant="outline"
      size="lg"
      className={SOCIAL_BUTTON}
      disabled={busy}
      onClick={() => void signInWithGoogle(lang, { onStart, onError })}
    >
      <GoogleLogo />
      {t("google")}
    </Button>
  );
}

function AppleButton({ busy, onStart, onError }: Props) {
  const { t } = useTranslation("auth");
  const [signIn, setSignIn] = useState<(() => Promise<void>) | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    prepareApple()
      .then((start) => current && setSignIn(() => start))
      .catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, []);

  if (failed) return null;
  return (
    // Apple's rules: black on white with an outline, their logo, their words, and never smaller
    // than the other sign-in buttons.
    <Button
      variant="outline"
      size="lg"
      className={SOCIAL_BUTTON}
      disabled={busy || !signIn}
      onClick={() => {
        // First, before any wait: see prepareApple.
        const result = signIn?.();
        onStart();
        result?.catch((error: unknown) => onError(isAppleCancel(error) ? null : error));
      }}
    >
      <AppleLogo />
      {t("apple")}
    </Button>
  );
}
