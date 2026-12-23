import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";

import { verifyStandardWebhook, WebhookVerificationError } from "./standard-webhook";

const raw = Buffer.from("a test secret, used nowhere else");
const secret = `v1,whsec_${raw.toString("base64")}`;
const body = '{"user":{"email":"a@example.com"}}';

function sign(content: string, ageSeconds = 0) {
  const timestamp = String(Math.floor(Date.now() / 1000) - ageSeconds);
  const mac = createHmac("sha256", raw).update(`id.${timestamp}.${content}`).digest("base64");
  return { id: "id", timestamp, signature: `v1,${mac}` };
}

describe("verifyStandardWebhook", () => {
  it("accepts a genuine request, also while a key is being replaced", async () => {
    const headers = sign(body);
    await expect(verifyStandardWebhook(body, headers, secret)).resolves.toBeUndefined();
    headers.signature = `v1,AAAA ${headers.signature}`;
    await expect(verifyStandardWebhook(body, headers, secret)).resolves.toBeUndefined();
  });

  it("refuses a changed body, an old request and a missing version", async () => {
    const refused = (b: string, h: ReturnType<typeof sign>) =>
      expect(verifyStandardWebhook(b, h, secret)).rejects.toThrow(WebhookVerificationError);
    await refused(body + " ", sign(body));
    await refused(body, sign(body, 6 * 60));
    await refused(body, { ...sign(body), signature: "nonsense" });
    await refused(body, { ...sign(body), timestamp: "soon" });
  });
});
