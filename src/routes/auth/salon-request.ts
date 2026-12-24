import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import type { SalonRequest } from "@/features/booking/server/salon-request.server";

/**
 * For the Dallty team, from the email about a request: call the salon, then say yes or no.
 * Plain HTML made by the server, so nothing about it is in the files the website sends to people.
 * Opening it changes nothing (mail programs open links by themselves); only the buttons do.
 */
const link = z.object({ id: z.string().uuid(), key: z.string().min(20).max(100) });

const safe = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

function page(body: string, status = 200) {
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Dallty</title><style>
body{font:17px/1.5 system-ui,sans-serif;max-width:28rem;margin:0 auto;padding:24px 16px;color:#10231c;background:#fbfbf8}
h1{font-size:26px;line-height:1.2;margin:0 0 16px}dl{background:#fff;border:1px solid #dfe3da;border-radius:20px;padding:4px 18px;margin:0 0 16px}
dl div{display:flex;justify-content:space-between;gap:16px;padding:12px 0;border-top:1px solid #eceee8}dl div:first-child{border:0}dt{color:#5b6a63}dd{margin:0;font-weight:600;text-align:end;overflow-wrap:anywhere}
.b{display:block;box-sizing:border-box;width:100%;padding:15px;border-radius:16px;border:1px solid #cfd5ca;background:#fff;font:600 17px system-ui,sans-serif;color:inherit;text-align:center;text-decoration:none;cursor:pointer}
.y{background:#c5e938;border-color:#c5e938}form{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}.n{background:#ffe08a;border-radius:16px;padding:16px;font-weight:600}
</style>${body}</html>`,
    {
      status,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
      },
    },
  );
}

const STATE: Record<string, string> = {
  pending: "Waiting for your answer",
  confirmed: "Confirmed",
  cancelled: "Cancelled",
};

async function show(id: string, key: string, notice = "") {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { openRequest, whenOf } = await import("@/features/booking/server/salon-request.server");
  const { formatMoney } = await import("@/lib/countries");
  const r: SalonRequest = await openRequest(supabaseAdmin, id, key);
  const money = (amount: number) => formatMoney(amount, r.currency, "en");
  const when = whenOf(r);
  const rows = [
    ["Status", STATE[r.status] ?? r.status],
    ["Service", [r.service, r.person].filter(Boolean).join(", ")],
    ["When", `${when.date}, ${when.time}`],
    ["Price", r.price ? money(r.price) : "Not known"],
    ["Paid online", r.paid ? `${money(r.paid)} with ${r.paidWith}` : "Nothing"],
    ["Client", r.client],
    ["Phone", r.clientPhone],
    ["Email", r.clientEmail],
    ["Reference", r.reference],
  ].filter(([, value]) => value);
  const refund =
    r.status !== "confirmed" && r.status !== "pending" && r.paid
      ? `Send ${money(r.paid)} back to the client in ${r.paidWith}.`
      : "";
  const buttons =
    r.status === "pending" && !r.joined
      ? `${r.salonPhone ? `<a class="b" href="tel:${safe(r.salonPhone)}">Call the salon: ${safe(r.salonPhone)}</a>` : ""}
<form method="post"><button class="b" name="answer" value="no">Salon says no</button><button class="b y" name="answer" value="yes">Salon says yes</button></form>`
      : "";
  return page(
    `<h1>${safe(r.salon)}</h1>${[notice, refund]
      .filter(Boolean)
      .map((text) => `<p class="n" role="status">${safe(text)}</p>`)
      .join(
        "",
      )}<dl>${rows.map(([name, value]) => `<div><dt>${safe(name)}</dt><dd>${safe(value)}</dd></div>`).join("")}</dl>${buttons}`,
  );
}

async function handle(request: Request) {
  const query = new URL(request.url).searchParams;
  const given = link.safeParse({ id: query.get("id"), key: query.get("key") });
  const lost = () => page("<h1>This link does not work.</h1>", 404);
  if (!given.success) return lost();
  const { id, key } = given.data;
  try {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
    await assertRateLimit(supabaseAdmin, `salon_request:${id}`, 60, 10);
    if (request.method !== "POST") return await show(id, key);

    const answer = (await request.formData()).get("answer");
    if (answer !== "yes" && answer !== "no") return await show(id, key);
    const { answerRequest } = await import("@/features/booking/server/salon-request.server");
    const notice = await answerRequest(supabaseAdmin, id, key, answer === "yes").then(
      ({ told }) =>
        told
          ? "Done. The client got an email."
          : "Done, but no email reached the client. Call them.",
      (error: Error) => {
        if (error.message === "REQUEST_CLOSED") return "This request was already answered.";
        throw error;
      },
    );
    return await show(id, key, notice);
  } catch (error) {
    if (error instanceof Error && error.message === "REQUEST_NOT_FOUND") return lost();
    console.error("[salon-request]", id, error);
    return page("<h1>Something went wrong. Try again in a minute.</h1>", 500);
  }
}

export const Route = createFileRoute("/auth/salon-request")({
  server: {
    handlers: {
      GET: ({ request }) => handle(request),
      POST: ({ request }) => handle(request),
    },
  },
});
