import { supabase } from "@/integrations/supabase/client";
import { loadScript } from "@/lib/load-script";

import { createNonce } from "./nonce";
import { APPLE_SERVICES_ID } from "./providers";

const SCRIPT =
  "https://appleid.cdn-apple.com/appleauth/static/jsapi/appleid/1/en_US/appleid.auth.js";
const NAME_KEY = "dallty:apple-name";

type AppleAuth = {
  init(options: {
    clientId: string;
    scope: string;
    redirectURI: string;
    nonce: string;
    usePopup: true;
  }): void;
  signIn(): Promise<{
    authorization: { id_token: string };
    user?: { name?: { firstName?: string; lastName?: string } };
  }>;
};

/** Loaded ahead of the tap: Safari blocks a window that opens after a wait. */
export async function prepareApple(): Promise<() => Promise<void>> {
  const [nonce] = await Promise.all([createNonce(), loadScript(SCRIPT)]);
  const auth = (window as { AppleID?: { auth: AppleAuth } }).AppleID?.auth;
  if (!auth) throw new Error("Apple sign-in did not load");
  auth.init({
    clientId: APPLE_SERVICES_ID,
    scope: "name email",
    redirectURI: `${window.location.origin}/auth`,
    nonce: nonce.hashed,
    usePopup: true,
  });

  return async () => {
    const { authorization, user } = await auth.signIn();
    // Apple gives the name one single time, and does not want us to ask for it again.
    const name = [user?.name?.firstName, user?.name?.lastName].filter(Boolean).join(" ");
    if (name) sessionStorage.setItem(NAME_KEY, name);
    const { error } = await supabase.auth.signInWithIdToken({
      provider: "apple",
      token: authorization.id_token,
      nonce: nonce.raw,
    });
    if (error) throw error;
  };
}

/** The name Apple just gave us, to fill in the profile. */
export function appleName(): string {
  try {
    return sessionStorage.getItem(NAME_KEY) ?? "";
  } catch {
    return "";
  }
}

/** The browser did not let the window open. */
export function isPopupBlocked(error: unknown): boolean {
  return (error as { error?: unknown } | null)?.error === "popup_blocked_by_browser";
}

/** Closing Apple's window is a choice, not a problem to report. */
export function isAppleCancel(error: unknown): boolean {
  const code = (error as { error?: unknown } | null)?.error;
  return code === "popup_closed_by_user" || code === "user_cancelled_authorize";
}
