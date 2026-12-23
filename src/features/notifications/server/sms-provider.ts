/**
 * Dallty's own SMS abstraction — same shape as `email/email-provider.ts`: callers depend on
 * `SmsProvider` only, nothing throws at import time, and an unconfigured provider is an
 * honest `{ sent: false }`, never a crash.
 *
 * Today the only caller is the Supabase "Send SMS" auth hook (`routes/auth/sms-hook.ts`).
 * Booking notifications by SMS are still off — see `isSmsAvailable()`.
 */

export interface SendSmsParams {
  /** E.164; a missing leading "+" (how Supabase stores phones) is accepted. */
  to: string;
  text: string;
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

  constructor(
    private readonly clientId: string,
    private readonly clientSecret: string,
    private readonly senderName: string,
    private readonly baseUrl: string,
    /** Only for `services/sms-relay`, which gives Dallty the fixed address Ooredoo asks for. */
    private readonly relayKey: string | undefined,
  ) {}

  private relayHeaders(): Record<string, string> {
    return this.relayKey ? { "x-relay-key": this.relayKey } : {};
  }

  private async getToken(signal: AbortSignal): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now()) return this.token.value;
    const response = await fetch(`${this.baseUrl}/tmf-api/oauth/v4/token`, {
      method: "POST",
      headers: {
        ...this.relayHeaders(),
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
    return fetch(`${this.baseUrl}/tmf-api/communicationManagement/v4/communicationMessage`, {
      method: "POST",
      headers: {
        ...this.relayHeaders(),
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

  async send({ to, text }: SendSmsParams): Promise<SendSmsResult> {
    const phoneNumber = to.replace(/\D/g, "");
    if (!/^213[5679]\d{8}$/.test(phoneNumber)) {
      return { sent: false, reason: "unsupported_destination" };
    }
    try {
      const signal = AbortSignal.timeout(OOREDOO_TIMEOUT_MS);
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

let cached: SmsProvider | undefined;

/** Resolved lazily, once, on first actual send attempt — never at module load. */
export function getSmsProvider(): SmsProvider {
  if (cached) return cached;
  const clientId = process.env["OOREDOO_CLIENT_ID"];
  const clientSecret = process.env["OOREDOO_CLIENT_SECRET"];
  const senderName = process.env["OOREDOO_SMS_SENDER"];
  cached =
    clientId && clientSecret && senderName
      ? new OoredooSmsProvider(
          clientId,
          clientSecret,
          senderName,
          process.env["OOREDOO_API_BASE_URL"] || OOREDOO_BASE_URL,
          process.env["OOREDOO_RELAY_KEY"],
        )
      : new NullSmsProvider();
  return cached;
}

/** Whether the notification engine may send booking SMS. Off: no such channel is built yet. */
export function isSmsAvailable(): boolean {
  return false;
}
