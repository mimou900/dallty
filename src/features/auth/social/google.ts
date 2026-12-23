import { supabase } from "@/integrations/supabase/client";

import { createNonce } from "./nonce";
import { GOOGLE_CLIENT_ID } from "./providers";

/** Also written in public/google-signin.html, the page Google comes back to. */
const CHANNEL = "dallty-google";

let waiting: BroadcastChannel | null = null;

/** Google's own sign-in address, asking for a signed token and nothing else. */
export function googleUrl(options: {
  origin: string;
  lang: string;
  nonce: string;
  state: string;
}): string {
  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: `${options.origin}/google-signin.html`,
    response_type: "id_token",
    scope: "openid email profile",
    prompt: "select_account",
    nonce: options.nonce,
    state: options.state,
    hl: options.lang,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
}

/** What Google sent back. Null when the answer is not for this attempt. */
export function readGoogleAnswer(
  answer: unknown,
  state: string,
): { token: string | null; error: string | null } | null {
  if (typeof answer !== "string") return null;
  const params = new URLSearchParams(answer);
  if (params.get("state") !== state) return null;
  return { token: params.get("id_token"), error: params.get("error") };
}

/**
 * Signs in through a small Google window. `onStart` is called once the person has chosen an
 * account, so closing the window leaves the page exactly as it was.
 */
export async function signInWithGoogle(
  lang: string,
  handlers: { onStart: () => void; onError: (error: unknown) => void },
): Promise<void> {
  // Opened before any wait, or the browser blocks it.
  const popup = window.open("", CHANNEL, "popup,width=480,height=640");
  if (!popup) {
    handlers.onError(new Error("The Google window was blocked"));
    return;
  }
  try {
    const state = crypto.randomUUID();
    const nonce = await createNonce();

    // Google cuts the link between the two windows, so the answer comes over a channel that only
    // pages of this site can read.
    waiting?.close();
    const channel = new BroadcastChannel(CHANNEL);
    waiting = channel;
    channel.onmessage = async ({ data }) => {
      const answer = readGoogleAnswer(data, state);
      if (!answer) return;
      channel.close();
      if (!answer.token) {
        // Saying no is a choice, not a problem to report.
        if (answer.error !== "access_denied") handlers.onError(new Error(answer.error ?? "google"));
        return;
      }
      handlers.onStart();
      const { error } = await supabase.auth
        .signInWithIdToken({ provider: "google", token: answer.token, nonce: nonce.raw })
        .catch((error: unknown) => ({ error }));
      // On success the app hears about the new session and moves on by itself.
      if (error) handlers.onError(error);
    };
    popup.location.href = googleUrl({
      origin: window.location.origin,
      lang,
      nonce: nonce.hashed,
      state,
    });
  } catch (error) {
    popup.close();
    handlers.onError(error);
  }
}
