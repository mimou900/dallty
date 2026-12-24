import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Db } from "@/integrations/supabase/db";
import { answerRequest, openRequest, requestKey } from "./salon-request.server";

const ID = "00000001-1111-4111-8111-111111111111";
const db = {
  from: () => {
    throw new Error("the database was asked");
  },
} as unknown as Db;

beforeEach(() => void vi.stubEnv("SUPABASE_SECRET_KEY", "a secret"));
afterEach(() => void vi.unstubAllEnvs());

it("opens a request only with its own key", async () => {
  await expect(openRequest(db, ID, "x".repeat(43))).rejects.toThrow("REQUEST_NOT_FOUND");
  await expect(openRequest(db, ID, "short")).rejects.toThrow("REQUEST_NOT_FOUND");
  const other = requestKey("00000002-1111-4111-8111-111111111111");
  await expect(answerRequest(db, ID, other, true)).rejects.toThrow("REQUEST_NOT_FOUND");
  await expect(openRequest(db, ID, requestKey(ID))).rejects.toThrow("the database was asked");
});

it("makes no key without a secret", () => {
  vi.stubEnv("SUPABASE_SECRET_KEY", "");
  vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "");
  expect(() => requestKey(ID)).toThrow("REQUEST_LINK_OFF");
});
