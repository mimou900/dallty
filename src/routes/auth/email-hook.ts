import { createFileRoute } from "@tanstack/react-router";
import {
  readStandardWebhookHeaders,
  verifyStandardWebhook,
  WebhookVerificationError,
} from "@/lib/server/webhooks/standard-webhook";
import {
  sendEmail,
  type Email,
  type EmailKey,
} from "@/features/notifications/email-templates/send-email";
import { isLang, type Lang } from "@/lib/i18n";

/**
 * Dallty's own Supabase Auth "Send Email" hook — replaces the Lovable-hosted
 * pipeline previously at `/lovable/email/auth/webhook` (deleted; see
 * docs/DALLTY_VENDOR_INDEPENDENCE.md). That route required
 * `@lovable.dev/email-js` and Lovable's own hosted send API/proxy; this one
 * only needs Standard Webhooks verification (self-implemented,
 * `src/lib/server/webhooks/standard-webhook.ts`) and Dallty's `EmailProvider`
 * abstraction (`src/features/notifications/server/email-provider.ts`).
 *
 * Supabase Auth's Send Email hook runs the Postgres function
 * `public.send_auth_email` (migration 20260902000000), which signs the event
 * and posts it here. The signing secret lives in the database vault, so it is
 * never copied by hand; `SUPABASE_AUTH_EMAIL_HOOK_SECRET` is only a fallback.
 * The post is queued (pg_net), so a failed send shows in this route's logs and
 * in `net._http_response`, not in the visitor's sign-in request.
 *
 * Payload shape is Supabase's native Auth Hook body (NOT Lovable's wrapped
 * `{version, type:"auth", data:{...}}` shape):
 *   { user: {...}, email_data: { token, token_hash, redirect_to,
 *     email_action_type, site_url, token_new, token_hash_new } }
 * https://supabase.com/docs/guides/auth/auth-hooks/send-email-hook
 */

interface SupabaseAuthHookPayload {
  user: {
    id?: string;
    email?: string;
    new_email?: string;
    user_metadata?: Record<string, unknown>;
  };
  email_data: {
    token: string;
    token_hash: string;
    redirect_to: string;
    email_action_type:
      "signup" | "invite" | "magiclink" | "recovery" | "email_change" | "reauthentication";
    site_url: string;
    token_hash_new?: string;
  };
}

const KEYS: Record<SupabaseAuthHookPayload["email_data"]["email_action_type"], EmailKey> = {
  signup: "auth_welcome",
  invite: "auth_invite",
  magiclink: "auth_code",
  recovery: "auth_reset",
  email_change: "auth_email_change",
  reauthentication: "auth_verify",
};

/** The page they are on now says it best; then what they last used; then what they signed up in. */
async function langOf({ user, email_data }: SupabaseAuthHookPayload): Promise<Lang> {
  const onPage = email_data.redirect_to?.match(/[?&]lang=(\w+)/)?.[1];
  if (isLang(onPage)) return onPage;
  if (isLang(user.user_metadata?.locale)) return user.user_metadata.locale;
  if (!user.id) return "en";
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { userLang } = await import("@/features/notifications/email-templates/lang.server");
    return await userLang(supabaseAdmin, user.id);
  } catch {
    return "en"; // a code in the wrong language beats no code
  }
}

function emailsFor(
  { user, email_data }: SupabaseAuthHookPayload,
  lang: Lang,
  supabaseUrl: string,
): { to: string; email: Email }[] {
  const type = email_data.email_action_type;
  const link = (hash: string) =>
    `${supabaseUrl}/auth/v1/verify?${new URLSearchParams({
      token: hash,
      type,
      redirect_to: email_data.redirect_to || "https://www.dallty.com",
    })}`;

  if (type === "email_change") {
    // The new address confirms with token_hash. When Supabase also wants the old address to
    // agree, it sends token_hash_new for that one (the names are swapped on their side).
    // Accounts made with a phone number have no old address.
    const vars = { email: user.new_email ?? "" };
    return [
      { to: user.new_email, hash: email_data.token_hash },
      { to: user.email, hash: email_data.token_hash_new },
    ].flatMap(({ to, hash }) =>
      to && hash ? [{ to, email: { key: KEYS[type], lang, vars, ctaUrl: link(hash) } }] : [],
    );
  }
  if (!user.email) return [];
  const byCode = type === "signup" || type === "magiclink" || type === "reauthentication";
  return [
    {
      to: user.email,
      email: {
        key: KEYS[type],
        lang,
        code: byCode ? email_data.token : undefined,
        ctaUrl: byCode && type !== "signup" ? undefined : link(email_data.token_hash),
      },
    },
  ];
}

let cachedSecret: string | undefined;

/** The database makes and keeps this secret (`send_auth_email` signs with it). */
async function hookSecret(): Promise<string | undefined> {
  if (cachedSecret) return cachedSecret;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data, error } = await supabaseAdmin.rpc("get_auth_email_hook_secret");
    if (error) throw error;
    if (data) return (cachedSecret = data);
  } catch (error) {
    console.error("[auth-email-hook] could not read the signing secret:", error);
  }
  return process.env["SUPABASE_AUTH_EMAIL_HOOK_SECRET"];
}

export const Route = createFileRoute("/auth/email-hook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const headers = readStandardWebhookHeaders(request);
        const body = await request.text();
        if (!headers) {
          return Response.json({ error: "missing webhook headers" }, { status: 401 });
        }

        const secret = await hookSecret();
        const supabaseUrl = process.env["SUPABASE_URL"];
        if (!secret || !supabaseUrl) {
          console.error("[auth-email-hook] not configured (no signing secret or SUPABASE_URL)");
          return Response.json({ error: "not configured" }, { status: 500 });
        }
        try {
          await verifyStandardWebhook(body, headers, secret);
        } catch (error) {
          if (error instanceof WebhookVerificationError) {
            return Response.json({ error: "signature verification failed" }, { status: 401 });
          }
          throw error;
        }

        let payload: SupabaseAuthHookPayload;
        try {
          payload = JSON.parse(body);
        } catch {
          return Response.json({ error: "invalid JSON body" }, { status: 400 });
        }

        // No code, no account: a throwaway address stops here even if the page was bypassed.
        if (payload.email_data.email_action_type === "signup" && payload.user.email) {
          const { isThrowawayDomain } = await import("@/features/auth/server/lasting-email.server");
          if (isThrowawayDomain(payload.user.email.split("@").at(-1) ?? "")) {
            return Response.json({ error: "throwaway address" }, { status: 422 });
          }
        }

        const emails = emailsFor(payload, await langOf(payload), supabaseUrl);
        const results = await Promise.all(emails.map(({ to, email }) => sendEmail(to, email)));
        const failed = results.find((r) => !r.sent);

        if (!emails.length || failed) {
          // Supabase treats a non-2xx as "email failed to send" and surfaces that to the
          // triggering auth request — an honest failure, not a silent swallow.
          const reason = failed && !failed.sent ? failed.reason : "no recipient";
          console.error("[auth-email-hook] send failed:", reason);
          return Response.json({ error: `email send failed: ${reason}` }, { status: 500 });
        }

        return Response.json({});
      },
    },
  },
});
