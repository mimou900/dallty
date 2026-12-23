import { createFileRoute } from "@tanstack/react-router";
import {
  readStandardWebhookHeaders,
  verifyStandardWebhook,
  WebhookVerificationError,
} from "@/lib/server/webhooks/standard-webhook";
import { sendVerificationCode } from "@/features/notifications/server/verification-code";
import { isLang } from "@/lib/i18n";

/**
 * Supabase Auth "Send SMS" hook — delivers phone login/signup/phone-change codes by
 * WhatsApp, or by SMS (Ooredoo) when WhatsApp cannot. Supabase still generates and verifies every code.
 *
 * NOT LIVE until an operator sets SUPABASE_AUTH_SMS_HOOK_SECRET and the WHATSAPP_* or
 * OOREDOO_* variables in production and enables the hook in Supabase. Once enabled it replaces Supabase's own
 * SMS delivery for ALL numbers, and non-Algerian numbers are refused.
 *
 * https://supabase.com/docs/guides/auth/auth-hooks/send-sms-hook
 */

interface SupabaseSmsHookPayload {
  user?: { phone?: string; new_phone?: string; user_metadata?: { locale?: unknown } };
  sms?: { otp?: string; phone?: string };
}

/** Error shape Supabase expects from an HTTP auth hook. */
function hookError(status: number, message: string) {
  return Response.json({ error: { http_code: status, message } }, { status });
}

export const Route = createFileRoute("/auth/sms-hook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env["SUPABASE_AUTH_SMS_HOOK_SECRET"];
        if (!secret) {
          console.error("[auth-sms-hook] not configured (missing SUPABASE_AUTH_SMS_HOOK_SECRET)");
          return hookError(500, "not configured");
        }

        const headers = readStandardWebhookHeaders(request);
        const body = await request.text();
        if (!headers) return hookError(401, "missing webhook headers");
        try {
          await verifyStandardWebhook(body, headers, secret);
        } catch (error) {
          if (error instanceof WebhookVerificationError) {
            return hookError(401, "signature verification failed");
          }
          throw error;
        }

        let payload: SupabaseSmsHookPayload;
        try {
          payload = JSON.parse(body);
        } catch {
          return hookError(400, "invalid JSON body");
        }

        // `sms.phone` is the real destination. `user.phone` is the OLD number during a phone
        // change, so it is only a safe fallback when no change is pending.
        const to = payload.sms?.phone || (payload.user?.new_phone ? "" : payload.user?.phone);
        const otp = payload.sms?.otp;
        if (!to || !otp) return hookError(400, "missing phone or otp");

        const locale = payload.user?.user_metadata?.locale;
        const result = await sendVerificationCode(to, otp, isLang(locale) ? locale : "en");
        if (!result.sent) {
          // Never log the number or the code.
          console.error("[auth-sms-hook] send failed:", result.reason, result.error ?? "");
          return result.reason === "unsupported_destination"
            ? hookError(400, "Only Algerian phone numbers can receive a code. Use email instead.")
            : hookError(500, "Could not send the code. Try again or use email.");
        }

        return Response.json({});
      },
    },
  },
});
