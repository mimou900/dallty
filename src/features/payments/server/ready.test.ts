import { afterEach, beforeEach, expect, it, vi } from "vitest";

const answer = (status: number) =>
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status })),
  );

beforeEach(() => {
  vi.resetModules();
  vi.stubEnv("STRIPE_SECRET_KEY", "k");
  vi.stubEnv("SLICKPAY_PUBLIC_KEY", "");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
const load = async () => (await import("./providers.server")).isReady;

it("offers a method only when its key is there and accepted", async () => {
  answer(401);
  expect(await (await load())("card")).toBe(false);
  vi.resetModules();
  answer(404);
  const isReady = await load();
  expect(await isReady("card")).toBe(true);
  expect(await isReady("card")).toBe(true);
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(await isReady("edahabia_cib")).toBe(false);
});

it("asks again after a bad moment on their side", async () => {
  answer(503);
  const isReady = await load();
  expect(await isReady("card")).toBe(true);
  answer(401);
  expect(await isReady("card")).toBe(false);
});
