/**
 * Gives Dallty one fixed outgoing address. Ooredoo only accepts calls from server addresses it
 * has approved, and Vercel's change. This passes the two calls Dallty makes on to Ooredoo,
 * unchanged, and refuses everything else.
 *
 * It keeps nothing, and never logs a number, a code or a key. See README.md.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

const PATHS = new Set([
  "/tmf-api/oauth/v4/token",
  "/tmf-api/communicationManagement/v4/communicationMessage",
]);
/** Everything Ooredoo needs. The relay key is not in the list, so it never leaves here. */
const HEADERS = [
  "authorization",
  "client_id",
  "client_secret",
  "content-type",
  "countrycode",
  "transactionid",
];
const MAX_BODY_BYTES = 8 * 1024;
/** Dallty gives up after 4.5 seconds, so waiting longer than that is pointless. */
const TIMEOUT_MS = 4_500;

const digest = (value) => createHash("sha256").update(value).digest();

/** @param {{ key: string, upstream?: string }} options */
export function createRelay({ key, upstream = "https://api.ooredoo.com" }) {
  if (!key || key.length < 32) throw new Error("RELAY_KEY must be at least 32 characters");
  const expected = digest(key);

  return createServer(async (request, response) => {
    const reply = (status, reason) => {
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(reason ? { code: "RELAY", reason } : { ok: true }));
    };

    if (request.method === "GET" && request.url === "/health") return reply(200);
    const given = request.headers["x-relay-key"];
    if (typeof given !== "string" || !timingSafeEqual(digest(given), expected)) {
      return reply(403, "wrong relay key");
    }
    if (request.method !== "POST" || !PATHS.has(request.url)) return reply(404, "not relayed");

    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of request) {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) return reply(413, "too large");
        chunks.push(chunk);
      }
      const headers = {};
      for (const name of HEADERS) {
        if (request.headers[name]) headers[name] = request.headers[name];
      }
      const answer = await fetch(upstream + request.url, {
        method: "POST",
        headers,
        body: Buffer.concat(chunks),
        redirect: "error",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const body = Buffer.from(await answer.arrayBuffer());
      console.log(request.url, answer.status);
      response.writeHead(answer.status, {
        "content-type": answer.headers.get("content-type") ?? "application/json",
      });
      response.end(body);
    } catch (error) {
      console.error(request.url, "failed:", error instanceof Error ? error.name : "unknown");
      if (!response.headersSent) reply(502, "Ooredoo could not be reached");
    }
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT) || 8080;
  createRelay({ key: process.env.RELAY_KEY ?? "" }).listen(port, "0.0.0.0", () => {
    console.log(`relay ready on ${port}`);
  });
}
