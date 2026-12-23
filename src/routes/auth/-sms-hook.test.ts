import { createHmac } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// @ts-expect-error plain JavaScript: it is deployed on its own, without the app's build.
import { createRelay } from "../../../services/sms-relay/server.mjs";

/**
 * The whole path of a sign-in code, with only Ooredoo itself replaced:
 * Supabase's signed request -> the hook -> the provider -> the relay -> a stand-in for Ooredoo.
 */

const KEY = "relay-key-used-in-tests-only-0123456789";
const hookKey = Buffer.from("a test secret, used nowhere else");
const MESSAGE_PATH = "/tmf-api/communicationManagement/v4/communicationMessage";

interface Call {
  path: string;
  headers: Record<string, unknown>;
  body: string;
}
let calls: Call[];
let answers: { status: number; body: unknown }[];
let servers: Server[];

async function listen(server: Server) {
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

let relayUrl: string;
beforeEach(async () => {
  calls = [];
  answers = [];
  servers = [];
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  const ooredoo = await listen(
    createServer(async (request, response) => {
      let body = "";
      for await (const chunk of request) body += chunk;
      calls.push({ path: request.url ?? "", headers: request.headers, body });
      const answer = request.url?.endsWith("/token")
        ? { status: 200, body: { access_token: `token-${calls.length}`, expires_in: 3600 } }
        : (answers.shift() ?? { status: 201, body: { state: "initial" } });
      response.writeHead(answer.status, { "content-type": "application/json" });
      response.end(JSON.stringify(answer.body));
    }),
  );
  relayUrl = await listen(createRelay({ key: KEY, upstream: ooredoo }));
  vi.stubEnv("SUPABASE_AUTH_SMS_HOOK_SECRET", `v1,whsec_${hookKey.toString("base64")}`);
  vi.stubEnv("OOREDOO_CLIENT_ID", "id");
  vi.stubEnv("OOREDOO_CLIENT_SECRET", "secret");
  vi.stubEnv("OOREDOO_SMS_SENDER", "Dallty");
  vi.stubEnv("OOREDOO_API_BASE_URL", relayUrl);
  vi.stubEnv("OOREDOO_RELAY_KEY", KEY);
  vi.resetModules();
});

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await Promise.all(
    servers.map((server) => {
      server.closeAllConnections();
      return new Promise((done) => server.close(done));
    }),
  );
});

async function callHook(payload: unknown, signWith = hookKey): Promise<Response> {
  const { Route } = await import("./sms-hook");
  const handlers = Route.options.server?.handlers as unknown as {
    POST: (context: { request: Request }) => Promise<Response>;
  };
  const body = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const mac = createHmac("sha256", signWith).update(`id.${timestamp}.${body}`).digest("base64");
  return handlers.POST({
    request: new Request("https://www.dallty.com/auth/sms-hook", {
      method: "POST",
      headers: {
        "webhook-id": "id",
        "webhook-timestamp": timestamp,
        "webhook-signature": `v1,${mac}`,
      },
      body,
    }),
  });
}

const signIn = (phone: string) => ({ user: { phone }, sms: { otp: "123456" } });
const messages = () => calls.filter((call) => call.path === MESSAGE_PATH);

describe("sign-in codes by SMS", () => {
  it("sends the code the way Ooredoo's specification asks", async () => {
    expect((await callHook(signIn("213550000000"))).status).toBe(200);

    const [token, message] = calls;
    expect(token.path).toBe("/tmf-api/oauth/v4/token");
    expect(token.headers).toMatchObject({ client_id: "id", client_secret: "secret" });
    expect(token.body).toBe("grant_type=client_credentials");
    expect(message.path).toBe(MESSAGE_PATH);
    expect(message.headers).toMatchObject({ authorization: "Bearer token-1", countrycode: "DZA" });
    expect(message.headers.transactionid).toMatch(/^\d+$/);
    expect(JSON.parse(message.body)).toEqual({
      content: "123456 is your Dallty verification code. Do not share it with anyone.",
      messageType: "sms",
      receiver: [{ phoneNumber: "213550000000" }],
      sender: { name: "Dallty" },
    });
    expect(calls.some((call) => "x-relay-key" in call.headers)).toBe(false);
  });

  it("sends a phone change to the new number, never the old one", async () => {
    const user = { phone: "213550000000", new_phone: "213660000000" };
    await callHook({ user, sms: { otp: "123456", phone: "213660000000" } });
    expect(messages()[0].body).toContain("213660000000");
    expect((await callHook({ user, sms: { otp: "123456" } })).status).toBe(400);
    expect(messages()).toHaveLength(1);
  });

  it("uses one token for several codes, and a new one when Ooredoo refuses it", async () => {
    await callHook(signIn("213550000000"));
    answers = [{ status: 401, body: {} }];
    expect((await callHook(signIn("213770000000"))).status).toBe(200);
    expect(calls.map((call) => call.path.split("/").pop())).toEqual([
      "token",
      "communicationMessage",
      "communicationMessage",
      "token",
      "communicationMessage",
    ]);
  });

  it("reports a failure instead of claiming the code was sent", async () => {
    answers = [
      { status: 201, body: { state: "failed" } },
      { status: 403, body: { code: "403", reason: "Forbidden" } },
    ];
    expect((await callHook(signIn("213550000000"))).status).toBe(500);
    expect((await callHook(signIn("213550000000"))).status).toBe(500);
    expect(messages()).toHaveLength(2);
  });

  it("sends nothing for a forged request or a foreign number", async () => {
    expect((await callHook(signIn("213550000000"), Buffer.from("wrong"))).status).toBe(401);
    expect((await callHook(signIn("33600000000"))).status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("never logs the number or the code", async () => {
    answers = [{ status: 500, body: { reason: "down" } }];
    await callHook(signIn("213550000000"));
    const logged = [...vi.mocked(console.log).mock.calls, ...vi.mocked(console.error).mock.calls]
      .flat()
      .join(" ");
    expect(logged).not.toMatch(/550000000|123456/);
  });
});

describe("the relay", () => {
  const post = (path: string, headers: Record<string, string>, body = "x") =>
    fetch(relayUrl + path, { method: "POST", headers, body }).then((answer) => answer.status);

  it("only passes on Dallty's two calls, with the right key", async () => {
    expect((await fetch(`${relayUrl}/health`)).status).toBe(200);
    expect(await post(MESSAGE_PATH, {})).toBe(403);
    expect(await post(MESSAGE_PATH, { "x-relay-key": "wrong" })).toBe(403);
    expect(await post("/tmf-api/anything", { "x-relay-key": KEY })).toBe(404);
    expect(await post(`${MESSAGE_PATH}/../x`, { "x-relay-key": KEY })).toBe(404);
    expect(await post(MESSAGE_PATH, { "x-relay-key": KEY }, "x".repeat(9000))).toBe(413);
    expect(calls).toHaveLength(0);
  });

  it("does not start without a proper key", () => {
    expect(() => createRelay({ key: "short" })).toThrow();
  });
});
