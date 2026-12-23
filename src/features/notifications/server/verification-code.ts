import { getSmsProvider, isAlgerianMobile, type SendSmsResult } from "./sms-provider";
import { sendWhatsAppCode } from "./whatsapp-code";
import type { Lang } from "@/lib/i18n";

/** Supabase abandons an HTTP auth hook after 5 seconds, so WhatsApp and SMS share this. */
const DEADLINE_MS = 4_500;

/** The code as a text message. */
export function sendCodeBySms(to: string, otp: string, signal?: AbortSignal) {
  return getSmsProvider().send({
    to,
    text: `${otp} is your Dallty verification code. Do not share it with anyone.`,
    signal,
  });
}

/**
 * WhatsApp first, because it costs far less; SMS when WhatsApp is not set up or refuses.
 * A number without WhatsApp is usually only reported a moment later, to
 * `routes/auth/whatsapp-webhook.ts`, which then sends the SMS.
 */
export async function sendVerificationCode(
  to: string,
  otp: string,
  lang: Lang,
): Promise<SendSmsResult> {
  // Also keeps strangers from running up a bill with expensive foreign numbers.
  if (!isAlgerianMobile(to)) return { sent: false, reason: "unsupported_destination" };
  const signal = AbortSignal.timeout(DEADLINE_MS);
  const whatsapp = await sendWhatsAppCode(to, otp, lang, signal);
  if (whatsapp.sent) return whatsapp;
  if (whatsapp.reason !== "not_configured") {
    console.error("[verification-code] WhatsApp failed, trying SMS:", whatsapp.error ?? "");
  }
  return sendCodeBySms(to, otp, signal);
}
