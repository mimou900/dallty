import { callCompany, slickPayBase } from "@/features/payments/server/providers.server";

/**
 * Sending dinars to salons, with the same company as Edahabia and CIB. It cannot take money
 * from a balance by itself: it makes one page, where one card payment reaches every salon's
 * account at once. https://developers.slick-pay.com/aggregation
 */
async function send(method: string, path: string, body?: unknown) {
  const key = process.env["SLICKPAY_PUBLIC_KEY"];
  if (!key) throw new Error("PAYMENT_METHOD_OFF");
  return callCompany("payouts", `${slickPayBase()}/users${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${key}`,
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

export async function addReceiver(p: {
  title: string;
  firstName: string;
  lastName: string;
  rib: string;
  phone: string;
  address: string;
}): Promise<string> {
  const made = (await send("POST", "/contacts", {
    title: p.title,
    firstname: p.firstName,
    lastname: p.lastName,
    rib: p.rib,
    phone: p.phone,
    address: p.address,
  })) as { uuid?: string };
  if (!made.uuid) throw new Error("PAYMENT_PROVIDER_ERROR");
  return made.uuid;
}

export async function payTogether(receivers: { uuid: string; amount: number }[]) {
  const made = (await send("POST", "/aggregations", {
    type: "amount",
    total: receivers.reduce((sum, r) => sum + r.amount, 0),
    contacts: receivers,
  })) as { id?: number | string; url?: string };
  if (!made.id || !made.url) throw new Error("PAYMENT_PROVIDER_ERROR");
  return { reference: String(made.id), url: made.url };
}

export async function wasPaid(reference: string): Promise<boolean> {
  const found = (await send("GET", `/aggregations/${encodeURIComponent(reference)}`)) as {
    completed?: number | boolean;
  };
  return Number(found.completed) === 1;
}

/** Throws when the page can still be paid, so nobody is ever paid twice. */
export async function closePage(reference: string) {
  await send("DELETE", `/aggregations/${encodeURIComponent(reference)}`);
}
