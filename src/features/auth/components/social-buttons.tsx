import { useEffect, useRef, useState } from "react";

import { Loader } from "@/components/icons";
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

/** Google and Apple, the same shape as the email button. */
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
  const [pressed, setPressed] = useState(false);
  const opening = busy && pressed;
  return (
    // Google's rules: their logo in its own colours, on white, with their words.
    <Button
      variant="outline"
      size="lg"
      className={SOCIAL_BUTTON}
      disabled={busy}
      aria-busy={opening}
      onClick={() => {
        setPressed(true);
        void signInWithGoogle(lang, { onStart, onError });
      }}
    >
      {opening ? <Loader className="animate-spin" /> : <GoogleLogo />}
      {t(opening ? "opening" : "google")}
    </Button>
  );
}

type Start = () => Promise<void>;

function AppleButton({ busy, onStart, onError }: Props) {
  const { t } = useTranslation("auth");
  // Got ready before the tap, so that Apple's window opens at once. On a slow connection the tap
  // comes first: then it waits for Apple, and a load that failed is tried again.
  const ready = useRef<Start | null>(null);
  const [pressed, setPressed] = useState(false);
  const opening = busy && pressed;

  useEffect(() => {
    let current = true;
    prepareApple()
      .then((start) => {
        if (current) ready.current = start;
      })
      .catch(() => undefined);
    return () => {
      current = false;
    };
  }, []);

  return (
    // Apple's rules: black on white with an outline, their logo, their words, and never smaller
    // than the other sign-in buttons.
    <Button
      variant="outline"
      size="lg"
      className={SOCIAL_BUTTON}
      disabled={busy}
      aria-busy={opening}
      onClick={() => {
        // First, before any wait: see prepareApple.
        const result = ready.current
          ? ready.current()
          : prepareApple().then((start) => {
              ready.current = start;
              return start();
            });
        setPressed(true);
        onStart();
        result.catch((error: unknown) => {
          setPressed(false);
          onError(isAppleCancel(error) ? null : error);
        });
      }}
    >
      {/* Apple can take a few seconds to open its window. */}
      {opening ? <Loader className="animate-spin" /> : <AppleLogo />}
      {t(opening ? "opening" : "apple")}
    </Button>
  );
}
