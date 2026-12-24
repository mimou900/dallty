import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { providerFor, slickPay, stripe, type StartPayment } from "./providers.server";

const payment: StartPayment = {
  intentId: "bill-1",
  amount: 1500,
  currency: "DZD",
  label: "Coupe, Salon",
  lang: "ar",
  customer: { name: "Amina Ben Ali", phone: "+213550000000", email: "a@example.test" },
  returnUrl: "https://example.test/pay?bill=bill-1",
  notifyUrl: "https://example.test/auth/payment-update?bill=bill-1",
};

const fetchMock = vi.fn();
const answer = (body: unknown, status = 200) =>
  fetchMock.mockResolvedValueOnce(new Response(JSON.stringify(body), { status }));
const sent = () => fetchMock.mock.calls[0] as [string, RequestInit & { headers: Headers }];

beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  fetchMock.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("slickPay", () => {
  const pay = slickPay("key", "https://pay.test/api/v2");

  it("asks for the price in dinars and returns the page", async () => {
    answer({ success: 1, id: 42, url: "https://satim.test/x" });
    expect(await pay.start(payment)).toEqual({ reference: "42", url: "https://satim.test/x" });
    const [url, init] = sent();
    expect(url).toBe("https://pay.test/api/v2/users/invoices");
    expect(JSON.parse(String(init.body))).toMatchObject({
      amount: 1500,
      firstname: "Amina",
      lastname: "Ben Ali",
      url: payment.returnUrl,
      webhook_url: payment.notifyUrl,
    });
  });

  it("tries a second time, and no more", async () => {
    answer({}, 500);
    answer({ id: 43, url: "https://satim.test/y" });
    expect((await pay.start(payment)).reference).toBe("43");
    answer({}, 500);
    answer({}, 500);
    await expect(pay.start(payment)).rejects.toThrow("PAYMENT_PROVIDER_ERROR");
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("refuses another currency before calling anyone", async () => {
    await expect(pay.start({ ...payment, currency: "EUR" })).rejects.toThrow("PAYMENT_CURRENCY");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is paid only when completed", async () => {
    answer({ completed: 0 });
    expect((await pay.read("42")).state).toBe("open");
    answer({ completed: 1 });
    expect((await pay.read("42")).state).toBe("paid");
  });
});

describe("stripe", () => {
  const pay = stripe("sk");

  it("sends cents, the bill's number and a page language it knows", async () => {
    answer({ id: "cs_1", url: "https://checkout.test/1" });
    expect(await pay.start(payment)).toEqual({ reference: "cs_1", url: "https://checkout.test/1" });
    const form = new URLSearchParams(String(sent()[1].body));
    expect(form.get("line_items[0][price_data][unit_amount]")).toBe("150000");
    expect(form.get("line_items[0][price_data][currency]")).toBe("dzd");
    expect(form.get("client_reference_id")).toBe("bill-1");
    expect(form.get("locale")).toBe("auto");
  });

  it("tells paid, open and expired apart", async () => {
    const session = { amount_total: 150000, currency: "dzd", payment_status: "unpaid" };
    answer({ ...session, status: "open" });
    expect((await pay.read("cs_1")).state).toBe("open");
    answer({ ...session, status: "expired" });
    expect((await pay.read("cs_1")).state).toBe("closed");
    answer({ ...session, status: "complete", payment_status: "paid" });
    expect(await pay.read("cs_1")).toEqual({ state: "paid", minorUnits: 150000, currency: "DZD" });
  });

  it("fails when they refuse, without repeating their words", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    answer({ error: { message: "secret detail" } }, 401);
    await expect(pay.read("cs_1")).rejects.toThrow("PAYMENT_PROVIDER_ERROR");
    expect(JSON.stringify(log.mock.calls)).not.toContain("secret detail");
  });
});

it("is off without a key", () => {
  vi.stubEnv("STRIPE_SECRET_KEY", "");
  vi.stubEnv("SLICKPAY_PUBLIC_KEY", "");
  expect(providerFor("card")).toBeNull();
  expect(providerFor("edahabia_cib")).toBeNull();
});
