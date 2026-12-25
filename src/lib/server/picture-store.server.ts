import { createHash, createHmac } from "node:crypto";

/**
 * The pictures are in a Cloudflare R2 bucket, read by anyone at img.dallty.com and written only
 * with the key in R2_ACCESS_KEY_ID and R2_SECRET_ACCESS_KEY. R2 speaks Amazon's S3 language:
 * every request carries a signature (AWS Signature Version 4), here always in the address.
 */
const ACCOUNT = "92ca9bbc8fbdf99dceaaeed5660b8d38";
const BUCKET = "dallty-pictures";
export const STORE_ORIGIN = `https://${ACCOUNT}.r2.cloudflarestorage.com`;

/** Names never change content: a new picture gets a new name. */
export const KEEP = "public, max-age=31536000, immutable";

export type StoreKey = { id: string; secret: string };

export function storeKey(): StoreKey | null {
  const id = process.env["R2_ACCESS_KEY_ID"]?.trim();
  const secret = process.env["R2_SECRET_ACCESS_KEY"]?.trim();
  return id && secret ? { id, secret } : null;
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");
const hmac = (key: string | Buffer, text: string) =>
  createHmac("sha256", key).update(text).digest();
const encode = (text: string) =>
  encodeURIComponent(text).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );

/** An address that allows one request, for `seconds`, with exactly these headers. */
export function signedAddress({
  key,
  method,
  url,
  headers = {},
  seconds,
  region = "auto",
  now = new Date(),
}: {
  key: StoreKey;
  method: "GET" | "PUT";
  url: URL;
  headers?: Record<string, string>;
  seconds: number;
  region?: string;
  now?: Date;
}): string {
  const time = now.toISOString().replace(/[-:]|\.\d{3}/g, "");
  const day = time.slice(0, 8);
  const scope = `${day}/${region}/s3/aws4_request`;
  const signed = Object.entries({ ...headers, host: url.host })
    .map(([name, value]) => [name.toLowerCase(), value.trim()])
    .sort(([a], [b]) => (a < b ? -1 : 1));
  const names = signed.map(([name]) => name).join(";");
  const query = Object.entries({
    ...Object.fromEntries(url.searchParams),
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${key.id}/${scope}`,
    "X-Amz-Date": time,
    "X-Amz-Expires": String(seconds),
    "X-Amz-SignedHeaders": names,
  })
    .map(([name, value]) => `${encode(name)}=${encode(value)}`)
    .sort()
    .join("&");
  const request = [
    method,
    url.pathname,
    query,
    ...signed.map(([name, value]) => `${name}:${value}`),
    "",
    names,
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const signingKey = [day, region, "s3", "aws4_request"].reduce<string | Buffer>(
    hmac,
    `AWS4${key.secret}`,
  );
  const signature = hmac(
    signingKey,
    ["AWS4-HMAC-SHA256", time, scope, sha256(request)].join("\n"),
  ).toString("hex");
  return `${url.origin}${url.pathname}?${query}&X-Amz-Signature=${signature}`;
}

/** Lets a browser store this one picture, of this kind and size, in the next five minutes. */
export function uploadAddress(key: StoreKey, name: string, type: string, size: number): string {
  return signedAddress({
    key,
    method: "PUT",
    url: new URL(`/${BUCKET}/${name}`, STORE_ORIGIN),
    headers: { "content-type": type, "content-length": String(size), "cache-control": KEEP },
    seconds: 300,
  });
}

/** What is stored, by name, with the MD5 of each. */
export async function storedPictures(key: StoreKey): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (const prefix of ["props/", "hero/", "salons/", "landing/"]) {
    let after = "";
    do {
      const url = new URL(`/${BUCKET}`, STORE_ORIGIN);
      url.searchParams.set("list-type", "2");
      url.searchParams.set("prefix", prefix);
      if (after) url.searchParams.set("start-after", after);
      const response = await fetch(signedAddress({ key, method: "GET", url, seconds: 60 }));
      const text = await response.text();
      if (!response.ok) throw new Error(`Picture list refused: ${response.status}`);
      for (const [, item] of text.matchAll(/<Contents>(.*?)<\/Contents>/gs)) {
        const name = item.match(/<Key>(.*?)<\/Key>/)?.[1];
        const mark = item.match(/<ETag>(?:&quot;|")?([0-9a-f]+)/)?.[1];
        if (name) found.set((after = name), mark ?? "");
      }
      if (!text.includes("<IsTruncated>true")) after = "";
    } while (after);
  }
  return found;
}
