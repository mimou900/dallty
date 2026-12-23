import { createHmac, timingSafeEqual } from "node:crypto";
import type { SendSmsResult } from "./sms-provider";
import type { Lang } from "@/lib/i18n";

/**
 * Verification codes through Meta's WhatsApp Cloud API. Meta requires an approved
 * "authentication" template for codes and charges for each one delivered.
 * https://developers.facebook.com/documentation/business-messaging/whatsapp/templates/authentication-templates/copy-code-button-authentication-templates
 */

const API_URL = "https://graph.facebook.com/v27.0";
/** The template's name in WhatsApp Manager. It must exist in English, French and Arabic. */
const TEMPLATE = "dallty_code";
/** Leaves time to send an SMS instead before Supabase gives up. */
const TIMEOUT_MS = 2_000;
/** Meta may repeat old reports for days. After this, a late code would only confuse. */
const RESEND_WITHIN_MS = 5 * 60_000;

function config() {
  const token = process.env["WHATSAPP_ACCESS_TOKEN"];
  const phoneNumberId = process.env["WHATSAPP_PHONE_NUMBER_ID"];
  const appSecret = process.env["WHATSAPP_APP_SECRET"];
  // Without the app secret no failure report can be trusted, so SMS could never take over.
  return token && phoneNumberId && appSecret ? { token, phoneNumberId, appSecret } : null;
}

export async function sendWhatsAppCode(
  to: string,
  otp: string,
  lang: Lang,
  signal: AbortSignal,
): Promise<SendSmsResult> {
  const settings = config();
  if (!settings) return { sent: false, reason: "not_configured" };
  const code = [{ type: "text", text: otp }];
  try {
    const response = await fetch(`${API_URL}/${settings.phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${settings.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: to.replace(/\D/g, ""),
        type: "template",
        template: {
          name: TEMPLATE,
          language: { code: lang },
          components: [
            { type: "body", parameters: code },
            { type: "button", sub_type: "url", index: "0", parameters: code },
          ],
        },
        // Comes back with the delivery report, so the code never has to be stored here.
        biz_opaque_callback_data: JSON.stringify({ otp, at: Date.now() }),
      }),
      redirect: "error",
      signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
    });
    if (response.ok) return { sent: true };
    // Only the number: Meta's sentence may repeat the phone number.
    const data = (await response.json().catch(() => ({}))) as { error?: { code?: number } };
    throw new Error(`HTTP ${response.status} code ${data.error?.code ?? "unknown"}`);
  } catch (error) {
    return {
      sent: false,
      reason: "provider_error",
      error: error instanceof Error ? error.message : "unknown error",
    };
  }
}

/** Whether Meta signed this body with our app's secret. */
export function isFromWhatsApp(body: string, signature: string | null): boolean {
  const settings = config();
  if (!settings || !signature) return false;
  const expected = Buffer.from(
    `sha256=${createHmac("sha256", settings.appSecret).update(body).digest("hex")}`,
  );
  const given = Buffer.from(signature);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

interface StatusReport {
  entry?: {
    changes?: {
      value?: {
        metadata?: { phone_number_id?: string };
        statuses?: {
          status?: string;
          recipient_id?: string;
          errors?: { code?: number }[];
          biz_opaque_callback_data?: string;
        }[];
      };
    }[];
  }[];
}

export interface UndeliveredCode {
  to: string;
  otp: string;
  errorCode: number | undefined;
}

/** The codes in a report that never arrived and are still worth sending another way. */
export function undeliveredCodes(report: StatusReport): UndeliveredCode[] {
  const ours = config()?.phoneNumberId;
  return (report.entry ?? [])
    .flatMap((entry) => entry.changes ?? [])
    .filter(({ value }) => ours && value?.metadata?.phone_number_id === ours)
    .flatMap(({ value }) => value?.statuses ?? [])
    .flatMap((message) => {
      if (message.status !== "failed" || !message.recipient_id) return [];
      try {
        const { otp, at } = JSON.parse(message.biz_opaque_callback_data ?? "");
        if (typeof otp !== "string" || !(Date.now() - at < RESEND_WITHIN_MS)) return [];
        return [{ to: message.recipient_id, otp, errorCode: message.errors?.[0]?.code }];
      } catch {
        return []; // not one of our codes
      }
    });
}
