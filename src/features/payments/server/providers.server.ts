import { toMinorUnits, type OnlineMethod } from "@/features/payments/online-methods";

/**
 * The two companies that take money online, behind one small contract. The rest of the site only
 * knows "start", "read" and "close". Refunds are made by a person on the company's own website.
 *
 * Neither is ever believed on its word: a return page or a webhook only says "look again", and
 * the answer always comes from `read`, asked with our own secret key. That is also why no
 * webhook secret is needed.
 */

export type StartPayment = {
  intentId: string;
  amount: number;
  currency: string;
  /** "Coupe + barbe, Barber Art" */
  label: string;
  /** Shown on its own line, and already part of `amount`. Cards only. */
  fee?: { label: string; amount: number };
  /** For the company's records and ours: whose money this is. Never shown to the client. */
  record?: Record<string, string>;
  lang: string;
  customer: { name: string; phone: string; email: string };
  /** Where the client comes back, paid or not. */
  returnUrl: string;
  /** Where they come back after giving up, for a company that tells the two apart. */
  cancelUrl?: string;
  /** Called by the provider when something changes. */
  notifyUrl: string;
};

export type PaymentState = {
  state: "open" | "paid" | "closed";
  /** What the provider says was asked, when it says so, in the currency's smallest unit. */
  minorUnits?: number;
  currency?: string;
};

export interface PaymentProvider {
  readonly code: "slickpay" | "stripe";
  start(payment: StartPayment): Promise<{ reference: string; url: string }>;
  read(reference: string): Promise<PaymentState>;
  /** Makes an unpaid payment page unusable, so nobody pays the same booking twice. */
  close(reference: string): Promise<void>;
}

const TIMEOUT = 15_000;

function reason(body: string): string {
  try {
    const { error } = JSON.parse(body) as { error?: Record<string, unknown> };
    return [error?.type, error?.code, error?.param].filter((x) => typeof x === "string").join(" ");
  } catch {
    return "";
  }
}

export async function callCompany(name: string, url: string, init: RequestInit): Promise<unknown> {
  const answer = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT) });
  const body = await answer.text();
  if (!answer.ok) {
    // Codes only. Their sentences can repeat the client's name, email or phone number.
    console.error(`[payments] ${name} answered ${answer.status}`, reason(body));
    throw new Error("PAYMENT_PROVIDER_ERROR");
  }
  return JSON.parse(body);
}

/** Edahabia and CIB, on SATIM's page. Amounts in dinars. https://developers.slick-pay.com */
export function slickPay(key: string, base: string): PaymentProvider {
  const send = (method: string, path: string, body?: unknown) =>
    callCompany("slickpay", `${base}/users/invoices${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });

  return {
    code: "slickpay",
    async start(p) {
      if (p.currency !== "DZD") throw new Error("PAYMENT_CURRENCY");
      const [firstname, ...rest] = p.customer.name.trim().split(/\s+/);
      const invoice = {
        amount: p.amount,
        url: p.returnUrl,
        firstname: firstname || "Client",
        lastname: rest.join(" ") || firstname || "Dallty",
        phone: p.customer.phone,
        email: p.customer.email,
        address: "Algérie",
        items: [{ name: p.label, price: p.amount, quantity: 1 }],
        webhook_url: p.notifyUrl,
      };
      // Now and then it refuses once and takes the same invoice a moment later. A second invoice
      // is harmless: only the page returned here is ever shown to anyone.
      const made = (await send("POST", "", invoice).catch((failure: unknown) => {
        if (failure instanceof DOMException) throw failure; // Too slow already.
        return send("POST", "", invoice);
      })) as { id?: number | string; url?: string };
      if (!made.id || !made.url) throw new Error("PAYMENT_PROVIDER_ERROR");
      return { reference: String(made.id), url: made.url };
    },
    async read(reference) {
      const found = (await send("GET", `/${encodeURIComponent(reference)}`)) as {
        completed?: number | boolean;
      };
      return { state: Number(found.completed) === 1 ? "paid" : "open" };
    },
    async close(reference) {
      await send("DELETE", `/${encodeURIComponent(reference)}`);
    },
  };
}

type StripeSession = {
  id: string;
  url: string | null;
  status: "open" | "complete" | "expired";
  payment_status: "paid" | "unpaid" | "no_payment_required";
  amount_total: number;
  currency: string;
};

/** Cards from anywhere, Apple Pay and Google Pay, on Stripe's page. Amounts in cents. */
export function stripe(key: string): PaymentProvider {
  const send = (
    method: string,
    path: string,
    body?: Record<string, string>,
    idempotencyKey?: string,
  ) =>
    callCompany("stripe", `https://api.stripe.com/v1${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        ...(body && { "Content-Type": "application/x-www-form-urlencoded" }),
        ...(idempotencyKey && { "Idempotency-Key": idempotencyKey }),
      },
      body: body ? new URLSearchParams(body).toString() : undefined,
    });
  const session = (reference: string) =>
    send("GET", `/checkout/sessions/${encodeURIComponent(reference)}`) as Promise<StripeSession>;

  return {
    code: "stripe",
    async start(p) {
      const made = (await send(
        "POST",
        "/checkout/sessions",
        {
          mode: "payment",
          // Apple Pay and Google Pay come with cards, on the devices that have them.
          "payment_method_types[0]": "card",
          "line_items[0][quantity]": "1",
          "line_items[0][price_data][currency]": p.currency.toLowerCase(),
          "line_items[0][price_data][unit_amount]": String(
            toMinorUnits(p.amount, p.currency) - toMinorUnits(p.fee?.amount ?? 0, p.currency),
          ),
          "line_items[0][price_data][product_data][name]": p.label,
          ...(p.fee && {
            "line_items[1][quantity]": "1",
            "line_items[1][price_data][currency]": p.currency.toLowerCase(),
            "line_items[1][price_data][unit_amount]": String(
              toMinorUnits(p.fee.amount, p.currency),
            ),
            "line_items[1][price_data][product_data][name]": p.fee.label,
          }),
          ...Object.fromEntries(
            Object.entries(p.record ?? {}).map(([name, value]) => [
              `payment_intent_data[metadata][${name}]`,
              value,
            ]),
          ),
          success_url: p.returnUrl,
          cancel_url: p.cancelUrl ?? p.returnUrl,
          client_reference_id: p.intentId,
          expires_at: String(Math.floor(Date.now() / 1000) + 31 * 60),
          "payment_intent_data[statement_descriptor_suffix]": "DALLTY",
          // Stripe has no Arabic page: it follows the phone's language then.
          locale: p.lang === "fr" || p.lang === "en" ? p.lang : "auto",
          ...(p.customer.email && { customer_email: p.customer.email }),
        },
        p.intentId,
      )) as StripeSession;
      if (!made.url) throw new Error("PAYMENT_PROVIDER_ERROR");
      return { reference: made.id, url: made.url };
    },
    async read(reference) {
      const found = await session(reference);
      return {
        state:
          found.payment_status === "paid" ? "paid" : found.status === "expired" ? "closed" : "open",
        minorUnits: found.amount_total,
        currency: found.currency.toUpperCase(),
      };
    },
    async close(reference) {
      await send("POST", `/checkout/sessions/${encodeURIComponent(reference)}/expire`, {});
    },
  };
}

const accepted = new Map<OnlineMethod, boolean>();

/**
 * Whether the company takes our key, asked once per server by reading a bill that does not exist.
 * A wrong key then says "Soon", instead of failing when someone wants to pay. When the company
 * does not answer, the method stays on and is asked about again next time.
 */
export async function isReady(method: OnlineMethod): Promise<boolean> {
  const known = accepted.get(method);
  if (known !== undefined) return known;
  const [url, key] =
    method === "card"
      ? ["https://api.stripe.com/v1/checkout/sessions/none", process.env["STRIPE_SECRET_KEY"]]
      : [`${slickPayBase()}/users/invoices/0`, process.env["SLICKPAY_PUBLIC_KEY"]];
  if (!key) return false;
  try {
    const { status } = await fetch(url, {
      headers: { Authorization: `Bearer ${key}`, Accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(4_000),
    });
    const ready = status !== 401 && status !== 403;
    const log = ready ? console.info : console.error;
    log(`[payments] ${method}: key ${ready ? "accepted" : "refused"} (${status})`);
    if (status < 500) accepted.set(method, ready);
    return ready;
  } catch {
    // A key with a stray line break or accent cannot even be sent: that is ours to fix.
    return /^[\x21-\x7e]+$/.test(key);
  }
}

export function slickPayBase(): string {
  const host = process.env["SLICKPAY_SANDBOX"] === "true" ? "devapi" : "prodapi";
  return `https://${host}.slick-pay.com/api/v2`;
}

/** Null until its key is set in Vercel: the choice then says "Soon". */
export function providerFor(method: OnlineMethod): PaymentProvider | null {
  if (method === "card") {
    const key = process.env["STRIPE_SECRET_KEY"];
    return key ? stripe(key) : null;
  }
  const key = process.env["SLICKPAY_PUBLIC_KEY"];
  return key ? slickPay(key, slickPayBase()) : null;
}
