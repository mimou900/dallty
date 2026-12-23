import { createHmac } from "node:crypto";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/** WhatsApp first, SMS when it cannot: from Supabase's request to what Meta and Ooredoo receive. */

const hookKey = Buffer.from("a test secret, used nowhere else");
const PHONE = "213550000000";

let sent: { to: "whatsapp" | "sms"; body: Record<string, unknown>; init: RequestInit }[];
let whatsappAnswer: () => Response | Promise<Response>;

beforeAll(async () => {
  await Promise.all([import("./sms-hook"), import("./whatsapp-webhook")]);
}, 60_000);

beforeEach(() => {
  sent = [];
  whatsappAnswer = () => Response.json({ messages: [{ id: "wamid.1" }] });
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    if (url.endsWith("/token")) return Response.json({ access_token: "t", expires_in: 3600 });
    const to = url.startsWith("https://graph.facebook.com/") ? "whatsapp" : "sms";
    sent.push({ to, body: JSON.parse(String(init.body)), init });
    return to === "whatsapp" ? whatsappAnswer() : Response.json({ state: "initial" });
  });
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  for (const [name, value] of Object.entries({
    SUPABASE_AUTH_SMS_HOOK_SECRET: `v1,whsec_${hookKey.toString("base64")}`,
    OOREDOO_CLIENT_ID: "id",
    OOREDOO_CLIENT_SECRET: "secret",
    OOREDOO_SMS_SENDER: "Dallty",
    FIXIE_URL: "",
    WHATSAPP_ACCESS_TOKEN: "wa-token",
    WHATSAPP_PHONE_NUMBER_ID: "42",
    WHATSAPP_APP_SECRET: "app-secret",
    WHATSAPP_WEBHOOK_VERIFY_TOKEN: "verify-me",
  }))
    vi.stubEnv(name, value);
  vi.resetModules();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Handler = (context: { request: Request }) => Response | Promise<Response>;

async function askForCode(phone = PHONE, locale?: string) {
  const { Route } = await import("./sms-hook");
  const { POST } = Route.options.server?.handlers as unknown as { POST: Handler };
  const body = JSON.stringify({
    user: { phone, user_metadata: { locale } },
    sms: { otp: "123456" },
  });
  const time = String(Math.floor(Date.now() / 1000));
  const mac = createHmac("sha256", hookKey).update(`id.${time}.${body}`).digest("base64");
  const headers = {
    "webhook-id": "id",
    "webhook-timestamp": time,
    "webhook-signature": `v1,${mac}`,
  };
  return POST({ request: new Request("https://x/", { method: "POST", headers, body }) });
}

async function webhook() {
  const { Route } = await import("./whatsapp-webhook");
  return Route.options.server?.handlers as unknown as { GET: Handler; POST: Handler };
}

/** Meta's report about the WhatsApp message that was just sent. */
async function report(status: string, { secret = "app-secret", phoneId = "42" } = {}) {
  const callback = sent.find(({ to }) => to === "whatsapp")?.body.biz_opaque_callback_data;
  const message = {
    status,
    recipient_id: PHONE,
    errors: [{ code: 131026 }],
    biz_opaque_callback_data: callback,
  };
  const value = { metadata: { phone_number_id: phoneId }, statuses: [message] };
  const body = JSON.stringify({ entry: [{ changes: [{ field: "messages", value }] }] });
  const headers = {
    "x-hub-signature-256": `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`,
  };
  return (await webhook()).POST({
    request: new Request("https://x/", { method: "POST", headers, body }),
  });
}

const channels = () => sent.map(({ to }) => to);

describe("codes by WhatsApp", () => {
  it("sends the template the way Meta asks, in the visitor's language, and no SMS", async () => {
    expect((await askForCode(PHONE, "ar")).status).toBe(200);
    expect(channels()).toEqual(["whatsapp"]);
    const code = [{ type: "text", text: "123456" }];
    expect(sent[0].body).toMatchObject({
      messaging_product: "whatsapp",
      to: PHONE,
      type: "template",
      template: {
        name: "dallty_code",
        language: { code: "ar" },
        components: [
          { type: "body", parameters: code },
          { type: "button", sub_type: "url", index: "0", parameters: code },
        ],
      },
    });
    expect(sent[0].init.headers).toMatchObject({ Authorization: "Bearer wa-token" });
    expect(sent[0].init.redirect).toBe("error");
  });

  it.each([
    ["refuses", () => Response.json({ error: { code: 131042 } }, { status: 400 })],
    ["is down", () => Promise.reject(new Error("network"))],
  ])("uses SMS at once when WhatsApp %s", async (_, answer) => {
    whatsappAnswer = answer;
    expect((await askForCode()).status).toBe(200);
    expect(channels()).toEqual(["whatsapp", "sms"]);
  });

  it("uses only SMS while WhatsApp is not fully set up", async () => {
    vi.stubEnv("WHATSAPP_APP_SECRET", "");
    expect((await askForCode()).status).toBe(200);
    expect(channels()).toEqual(["sms"]);
  });

  it("sends nothing to a foreign number", async () => {
    expect((await askForCode("33600000000")).status).toBe(400);
    expect(sent).toHaveLength(0);
  });
});

describe("a number without WhatsApp", () => {
  it("gets the same code by SMS", async () => {
    await askForCode();
    expect((await report("failed")).status).toBe(200);
    expect(channels()).toEqual(["whatsapp", "sms"]);
    expect(sent[1].body).toMatchObject({
      content: expect.stringContaining("123456"),
      receiver: [{ phoneNumber: PHONE }],
    });
  });

  it("gets no SMS when the message arrived, or was not ours", async () => {
    await askForCode();
    await report("delivered");
    await report("failed", { phoneId: "someone else" });
    expect(channels()).toEqual(["whatsapp"]);
  });

  it("gets no SMS from an old report", async () => {
    await askForCode();
    vi.useFakeTimers({ now: Date.now() + 6 * 60_000, toFake: ["Date"] });
    await report("failed");
    expect(channels()).toEqual(["whatsapp"]);
  });

  it("cannot be faked by a stranger", async () => {
    await askForCode();
    expect((await report("failed", { secret: "guess" })).status).toBe(401);
    expect(channels()).toEqual(["whatsapp"]);
  });

  it("never logs the number or the code", async () => {
    whatsappAnswer = () => Response.json({ error: { message: PHONE } }, { status: 400 });
    await askForCode();
    await report("failed");
    const logged = [...vi.mocked(console.log).mock.calls, ...vi.mocked(console.error).mock.calls];
    expect(logged.length).toBeGreaterThan(1);
    expect(logged.flat().join(" ")).not.toMatch(/550000000|123456/);
  });
});

describe("Meta's check of the address", () => {
  const ask = async (token: string) =>
    (await webhook()).GET({
      request: new Request(
        `https://x/?hub.mode=subscribe&hub.challenge=777&hub.verify_token=${token}`,
      ),
    });

  it("answers only the right token", async () => {
    expect(await (await ask("verify-me")).text()).toBe("777");
    expect((await ask("wrong")).status).toBe(403);
    vi.stubEnv("WHATSAPP_WEBHOOK_VERIFY_TOKEN", "");
    expect((await ask("")).status).toBe(403);
  });
});
