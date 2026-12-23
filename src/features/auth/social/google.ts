import { supabase } from "@/integrations/supabase/client";
import { loadScript } from "@/lib/load-script";

import { createNonce } from "./nonce";
import { GOOGLE_CLIENT_ID } from "./providers";

type GoogleIdentity = {
  initialize(options: {
    client_id: string;
    nonce: string;
    callback: (response: { credential: string }) => void;
  }): void;
  renderButton(
    parent: HTMLElement,
    options: {
      type: "standard";
      theme: "outline";
      size: "large";
      shape: "pill";
      text: "continue_with";
      logo_alignment: "center";
      width: number;
      locale: string;
    },
  ): void;
};

/** Google's widest button. */
const MAX_WIDTH = 400;

/**
 * Draws Google's own button inside `parent`. Google asks for its own button, and it is the one
 * that passes their brand review without questions.
 */
export async function renderGoogleButton(
  parent: HTMLElement,
  lang: string,
  handlers: { onStart: () => void; onError: (error: unknown) => void },
  isCurrent: () => boolean,
): Promise<void> {
  const [nonce] = await Promise.all([
    createNonce(),
    loadScript(`https://accounts.google.com/gsi/client?hl=${lang}`),
  ]);
  const identity = (window as { google?: { accounts?: { id?: GoogleIdentity } } }).google?.accounts
    ?.id;
  if (!identity) throw new Error("Google sign-in did not load");
  // The panel closed, or the language changed, while the script was loading.
  if (!isCurrent()) return;

  identity.initialize({
    client_id: GOOGLE_CLIENT_ID,
    nonce: nonce.hashed,
    callback: async ({ credential }) => {
      handlers.onStart();
      const { error } = await supabase.auth.signInWithIdToken({
        provider: "google",
        token: credential,
        nonce: nonce.raw,
      });
      // On success the app hears about the new session and moves on by itself.
      if (error) handlers.onError(error);
    },
  });
  parent.replaceChildren();
  identity.renderButton(parent, {
    type: "standard",
    theme: "outline",
    size: "large",
    shape: "pill",
    text: "continue_with",
    logo_alignment: "center",
    width: Math.min(MAX_WIDTH, Math.floor(parent.clientWidth)),
    locale: lang,
  });
}
