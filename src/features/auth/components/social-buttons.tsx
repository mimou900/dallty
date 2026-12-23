import { useEffect, useRef, useState } from "react";

import { AppleLogo } from "@/components/shared/brand-icons";
import { Button } from "@/components/ui/button";
import { isAppleCancel, prepareApple } from "@/features/auth/social/apple";
import { renderGoogleButton } from "@/features/auth/social/google";
import { APPLE_SERVICES_ID } from "@/features/auth/social/providers";
import { useLocale } from "@/lib/i18n";
import { useTranslation } from "@/lib/i18n/hooks";
import { cn } from "@/lib/utils";

type Props = {
  busy: boolean;
  onStart: () => void;
  onError: (error: unknown) => void;
};

/** Google and Apple. A button that cannot load is simply not shown: phone and email remain. */
export function SocialButtons(props: Props) {
  return (
    <>
      {APPLE_SERVICES_ID && <AppleButton {...props} />}
      <GoogleButton {...props} />
    </>
  );
}

function GoogleButton({ busy, onStart, onError }: Props) {
  const { lang } = useLocale();
  const box = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const handlers = useRef({ onStart, onError });
  handlers.current = { onStart, onError };

  useEffect(() => {
    let current = true;
    const parent = box.current;
    if (!parent) return;
    renderGoogleButton(
      parent,
      lang,
      {
        onStart: () => handlers.current.onStart(),
        onError: (error) => handlers.current.onError(error),
      },
      () => current,
    ).catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [lang]);

  if (failed) return null;
  return (
    // The height is kept so nothing jumps when Google's button arrives.
    <div
      ref={box}
      dir="ltr"
      className={cn(
        "flex min-h-11 w-full justify-center",
        busy && "pointer-events-none opacity-50",
      )}
    />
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
      className="w-full bg-white text-black [&_svg]:size-5"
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
