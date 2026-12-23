import { createCipheriv, pbkdf2, randomBytes } from "node:crypto";
import { promisify } from "node:util";
import {
  isAlgerianMobile,
  type SendSmsParams,
  type SendSmsResult,
  type SmsProvider,
} from "./sms-provider";

/**
 * SMS through Dallty's own Android phone and SIM card, with the free app SMSGate in its
 * "Cloud Server" mode. The app's server only passes the message on to the phone: the text and the
 * number are encrypted here and opened on the phone, with a passphrase the server never sees.
 *
 * https://docs.sms-gate.app/features/sending-messages/
 * https://docs.sms-gate.app/privacy/encryption/
 */

const API_URL = "https://api.sms-gate.app/3rdparty/v1/messages";
const TIMEOUT_MS = 4_500;
/** A code older than this is no use, so a phone that was offline must not send it. */
const MESSAGE_LIFETIME_SECONDS = 5 * 60;
/** The app's own default. More would make an older phone take seconds to open each message. */
const KEY_ITERATIONS = 75_000;

const deriveKey = promisify(pbkdf2);

async function encrypt(text: string, passphrase: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await deriveKey(passphrase, salt, KEY_ITERATIONS, 32, "sha1");
  // The app's format uses the salt as the IV too. Each value has a new one, so it never repeats.
  const cipher = createCipheriv("aes-256-cbc", key, salt);
  const data = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return `$aes-256-cbc/pbkdf2-sha1$i=${KEY_ITERATIONS}$${salt.toString("base64")}$${data.toString("base64")}`;
}

export class PhoneSmsProvider implements SmsProvider {
  readonly code = "phone";

  constructor(
    private readonly username: string,
    private readonly password: string,
    private readonly passphrase: string,
  ) {}

  async send({
    to,
    text,
    signal = AbortSignal.timeout(TIMEOUT_MS),
  }: SendSmsParams): Promise<SendSmsResult> {
    if (!isAlgerianMobile(to)) return { sent: false, reason: "unsupported_destination" };
    try {
      const [message, phoneNumber] = await Promise.all([
        encrypt(text, this.passphrase),
        encrypt(`+${to.replace(/\D/g, "")}`, this.passphrase),
      ]);
      const login = Buffer.from(`${this.username}:${this.password}`).toString("base64");
      // The phone reports in every 15 minutes. If it has been silent for an hour it is off, and an
      // error now is better than a customer waiting for a code that is not coming.
      const response = await fetch(`${API_URL}?deviceActiveWithin=1`, {
        method: "POST",
        headers: { Authorization: `Basic ${login}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          textMessage: { text: message },
          phoneNumbers: [phoneNumber],
          isEncrypted: true,
          ttl: MESSAGE_LIFETIME_SECONDS,
          priority: 100, // skips the app's own delays and working hours
        }),
        redirect: "error",
        signal,
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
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
