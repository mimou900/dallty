import { createDecipheriv, pbkdf2Sync } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const PHONE = "213550000000";
const PASSPHRASE = "only the phone knows this";

let calls: { url: string; init: RequestInit }[];
let answer: () => Response;

beforeEach(() => {
  calls = [];
  answer = () => Response.json({ id: "1", state: "Pending" }, { status: 202 });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    if (url.endsWith("/token")) return Response.json({ access_token: "t", expires_in: 3600 });
    return url.startsWith("https://api.ooredoo.com") ? Response.json({}) : answer();
  });
  for (const [name, value] of Object.entries({
    OOREDOO_CLIENT_ID: "",
    OOREDOO_CLIENT_SECRET: "",
    OOREDOO_SMS_SENDER: "",
    FIXIE_URL: "",
    SMSGATE_USERNAME: "user",
    SMSGATE_PASSWORD: "password",
    SMSGATE_PASSPHRASE: PASSPHRASE,
  }))
    vi.stubEnv(name, value);
  vi.resetModules();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function send(to = PHONE) {
  const { getSmsProvider } = await import("./sms-provider");
  return getSmsProvider().send({ to, text: "123456 is your code" });
}

/** What the app on the phone does, written from its documentation. */
function openOnPhone(value: string) {
  const [empty, algorithm, iterations, salt, data] = value.split("$");
  expect([empty, algorithm]).toEqual(["", "aes-256-cbc/pbkdf2-sha1"]);
  const iv = Buffer.from(salt, "base64");
  const key = pbkdf2Sync(PASSPHRASE, iv, Number(iterations.replace("i=", "")), 32, "sha1");
  const decipher = createDecipheriv("aes-256-cbc", key, iv);
  return decipher.update(data, "base64", "utf8") + decipher.final("utf8");
}

describe("SMS through our own phone", () => {
  it("sends a message only the phone can read, and that expires", async () => {
    expect(await send()).toEqual({ sent: true });
    const { url, init } = calls[0];
    expect(url).toBe("https://api.sms-gate.app/3rdparty/v1/messages?deviceActiveWithin=1");
    expect(init.headers).toMatchObject({ Authorization: `Basic ${btoa("user:password")}` });
    expect(init.redirect).toBe("error");
    expect(init.body).not.toMatch(/550000000|123456/);
    const body = JSON.parse(String(init.body));
    expect(body).toMatchObject({ isEncrypted: true, ttl: 300, priority: 100 });
    expect(openOnPhone(body.textMessage.text)).toBe("123456 is your code");
    expect(body.phoneNumbers.map(openOnPhone)).toEqual([`+${PHONE}`]);
  });

  it("never sends without the passphrase", async () => {
    vi.stubEnv("SMSGATE_PASSPHRASE", "");
    expect(await send()).toMatchObject({ sent: false, reason: "not_configured" });
    expect(calls).toHaveLength(0);
  });

  it("says so when the phone is off or the login is wrong", async () => {
    answer = () => Response.json({ message: PHONE }, { status: 400 });
    expect(await send()).toEqual({ sent: false, reason: "provider_error", error: "HTTP 400" });
  });

  it("refuses foreign numbers", async () => {
    expect(await send("33600000000")).toMatchObject({ reason: "unsupported_destination" });
    expect(calls).toHaveLength(0);
  });

  it("hands over to Ooredoo as soon as its keys are there", async () => {
    vi.stubEnv("OOREDOO_CLIENT_ID", "id");
    vi.stubEnv("OOREDOO_CLIENT_SECRET", "secret");
    vi.stubEnv("OOREDOO_SMS_SENDER", "Dallty");
    expect(await send()).toEqual({ sent: true });
    expect(calls.every(({ url }) => url.startsWith("https://api.ooredoo.com/"))).toBe(true);
  });
});
