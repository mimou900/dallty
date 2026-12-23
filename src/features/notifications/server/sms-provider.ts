import type { ProxyAgent } from "undici";
import { PhoneSmsProvider } from "./phone-sms-provider";

/**
 * Dallty's own SMS abstraction — same shape as `email/email-provider.ts`: callers depend on
 * `SmsProvider` only, nothing throws at import time, and an unconfigured provider is an
 * honest `{ sent: false }`, never a crash.
 *
 * Today it only carries sign-in codes that WhatsApp does not (`verification-code.ts`).
 * Booking notifications by SMS are still off — see `isSmsAvailable()`.
 */

export interface SendSmsParams {
  /** E.164; a missing leading "+" (how Supabase stores phones) is accepted. */
  to: string;
  text: string;
  /** Gives up when this fires, instead of after the provider's own time limit. */
  signal?: AbortSignal;
}

export type SendSmsResult =
  | { sent: true }
  | {
      sent: false;
      reason: "not_configured" | "unsupported_destination" | "provider_error";
      error?: string;
    };

export interface SmsProvider {
  readonly code: string;
  send(params: SendSmsParams): Promise<SendSmsResult>;
}

export function isAlgerianMobile(phone: string): boolean {
  return /^213[5679]\d{8}$/.test(phone.replace(/\D/g, ""));
}

const OOREDOO_BASE_URL = "https://api.ooredoo.com";
/** Covers token + send together: Supabase abandons an HTTP auth hook after 5 seconds. */
const OOREDOO_TIMEOUT_MS = 4_500;
const TOKEN_EXPIRY_MARGIN_MS = 60_000;

/**
 * Ooredoo "Communication Management" API (TMF681 v4), OAuth 2.0 client credentials.
 * Spec: https://developer.ooredoo.com/api/communication-management
 *
 * Chosen over Ooredoo's CAMARA OTP API because that one generates and validates its own
 * codes (its message must contain `{{code}}`), while Supabase Auth already owns Dallty's codes
 * and only needs a text delivered.
 *
 * Ooredoo documents this API as reaching "customers on the Ooredoo network". Delivery to
 * Mobilis/Djezzy numbers is unconfirmed; those sends are attempted, not blocked here.
 */
class OoredooSmsProvider implements SmsProvider {
  readonly code = "ooredoo";
  private token: { value: string; expiresAt: number } | undefined;
  private proxy: ProxyAgent | undefined;

  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
    private readonly senderName: string,
    private readonly baseUrl: string,
    /** Proxy with the fixed address Ooredoo approves (Fixie): it only accepts calls from those. */
    private readonly proxyUrl: string | undefined,
  ) {}

  /** `fetch`, through the proxy when there is one. It is a tunnel: the proxy cannot read inside. */
  private async request(path: string, request: RequestInit): Promise<Response> {
    const url = `${this.baseUrl}${path}`;
    // A redirect would carry the client secret, or the code, to wherever it points.
    const init: RequestInit = { ...request, redirect: "error" };
    if (!this.proxyUrl) return fetch(url, init);
    const undici = await import("undici");
    this.proxy ??= new undici.ProxyAgent({ uri: this.proxyUrl, proxyTunnel: true });
    // undici's own types differ slightly from the browser ones; at run time they are the same.
    return undici.fetch(url, {
      ...init,
      dispatcher: this.proxy,
    } as Parameters<typeof undici.fetch>[1]) as unknown as Promise<Response>;
  }

  private async getToken(signal: AbortSignal): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now()) return this.token.value;
    const response = await this.request("/tmf-api/oauth/v4/token", {
      method: "POST",
      headers: {
        client_id: this.clientId,
        client_secret: this.clientSecret,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({ grant_type: "client_credentials" }),
      signal,
    });
    if (!response.ok) throw new Error(`token request failed: HTTP ${response.status}`);
    const data = (await response.json()) as {
      access_token?: string;
      expires_in?: number | string;
    };
    if (!data.access_token) throw new Error("token response had no access_token");
    const lifetimeMs = (Number(data.expires_in) || 0) * 1000;
    this.token = {
      value: data.access_token,
      expiresAt: Date.now() + lifetimeMs - TOKEN_EXPIRY_MARGIN_MS,
    };
    return data.access_token;
  }

  private async post(phoneNumber: string, text: string, signal: AbortSignal): Promise<Response> {
    const token = await this.getToken(signal);
    return this.request("/tmf-api/communicationManagement/v4/communicationMessage", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json;charset=utf-8",
        countryCode: "DZA",
        transactionId: `${Date.now()}${Math.floor(Math.random() * 1e8)
          .toString()
          .padStart(8, "0")}`,
      },
      body: JSON.stringify({
        content: text,
        messageType: "sms",
        receiver: [{ phoneNumber }],
        sender: { name: this.senderName },
      }),
      signal,
    });
  }

  async send({
    to,
    text,
    signal = AbortSignal.timeout(OOREDOO_TIMEOUT_MS),
  }: SendSmsParams): Promise<SendSmsResult> {
    if (!isAlgerianMobile(to)) return { sent: false, reason: "unsupported_destination" };
    const phoneNumber = to.replace(/\D/g, "");
    try {
      let response = await this.post(phoneNumber, text, signal);
      if (response.status === 401) {
        // Token revoked before its stated expiry. Nothing was sent, so one retry is safe.
        this.token = undefined;
        response = await this.post(phoneNumber, text, signal);
      }
      const data = (await response.json().catch(() => ({}))) as {
        state?: string;
        code?: string;
        reason?: string;
      };
      if (!response.ok || data.state === "failed" || data.state === "cancelled") {
        const detail = [data.code, data.reason, data.state].filter(Boolean).join(" ");
        throw new Error(`HTTP ${response.status} ${detail}`.trim().slice(0, 300));
      }
      return { sent: true };
    } catch (error) {
      return {
        sent: false,
        reason: "provider_error",
        error: error instanceof Error ? error.message : "unknown error",
      };
    }
  }
}

class NullSmsProvider implements SmsProvider {
  readonly code = "none";

  async send(): Promise<SendSmsResult> {
    return { sent: false, reason: "not_configured" };
  }
}

/** Ooredoo once its keys are set; until then our own phone, if there is one. */
function createProvider(): SmsProvider {
  const clientId = process.env["OOREDOO_CLIENT_ID"];
  const clientSecret = process.env["OOREDOO_CLIENT_SECRET"];
  const senderName = process.env["OOREDOO_SMS_SENDER"];
  if (clientId && clientSecret && senderName) {
    return new OoredooSmsProvider(
      clientId,
      clientSecret,
      senderName,
      process.env["OOREDOO_API_BASE_URL"] || OOREDOO_BASE_URL,
      process.env["FIXIE_URL"],
    );
  }
  const username = process.env["SMSGATE_USERNAME"];
  const password = process.env["SMSGATE_PASSWORD"];
  const passphrase = process.env["SMSGATE_PASSPHRASE"];
  if (username && password && passphrase) {
    return new PhoneSmsProvider(username, password, passphrase);
  }
  return new NullSmsProvider();
}

let cached: SmsProvider | undefined;

/** Resolved lazily, once, on first actual send attempt — never at module load. */
export function getSmsProvider(): SmsProvider {
  return (cached ??= createProvider());
}

/** Whether the notification engine may send booking SMS. Off: no such channel is built yet. */
export function isSmsAvailable(): boolean {
  return false;
}
