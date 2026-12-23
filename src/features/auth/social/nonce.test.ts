import { createHash } from "node:crypto";
import { expect, it } from "vitest";

import { createNonce } from "./nonce";

it("hashes the way Supabase does, and never repeats", async () => {
  const a = await createNonce();
  const b = await createNonce();
  expect(a.hashed).toBe(createHash("sha256").update(a.raw).digest("hex"));
  expect(a.raw).not.toBe(b.raw);
});
