import { createHmac, timingSafeEqual } from "node:crypto";

import { createElement, type ComponentProps } from "react";
import { render } from "@react-email/render";

import { MessageEmail } from "@/features/notifications/email-templates/message";
import { getEmailProvider } from "@/features/notifications/server/email-provider";

/**
 * Emails to the Dallty team, and the pages their buttons open. The pages need no account: each
 * link carries a proof only the server can make. Everything here is in English and stays on the
 * server, so none of it is in the files the website sends to people.
 */
const TEAM_INBOX = "developer@dallty.com";
const SITE = "https://www.dallty.com";

const LINK_DAYS = 14;

/** `purpose` keeps the key of one page from opening another; `until` ends it, in seconds. */
export function teamKey(purpose: string, id: string, until: number): string {
  const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("TEAM_LINK_OFF");
  return createHmac("sha256", secret).update(`${purpose}:${id}:${until}`).digest("base64url");
}

export function assertTeamKey(purpose: string, id: string, until: number, key: string) {
  const expected = Buffer.from(teamKey(purpose, id, until));
  const given = Buffer.from(key);
  if (
    given.length !== expected.length ||
    !timingSafeEqual(given, expected) ||
    !(until * 1000 > Date.now())
  ) {
    throw new Error("TEAM_LINK_WRONG");
  }
}

export function teamLink(purpose: string, id: string) {
  const until = Math.floor(Date.now() / 1000) + LINK_DAYS * 24 * 60 * 60;
  return `${SITE}/auth/${purpose}?id=${id}&until=${until}&key=${teamKey(purpose, id, until)}`;
}

/** Never throws: what happened must not fail because of an email. */
export async function emailTeam(p: {
  tone: ComponentProps<typeof MessageEmail>["tone"];
  title: string;
  about: string;
  body: string;
  lines: string[];
  when?: { date: string; time: string };
  button?: { label: string; url: string };
  /** The same for the same event, so it is never sent twice. */
  once: string;
}) {
  try {
    const element = createElement(MessageEmail, {
      lang: "en",
      tone: p.tone,
      heading: p.title,
      body: p.body,
      footer: "Dallty team only. Do not forward: the button works without signing in.",
      when: p.when,
      quote: p.lines.join("\n"),
      cta: p.button?.label,
      ctaUrl: p.button?.url,
    });
    const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);
    const send = () =>
      getEmailProvider().send({
        to: TEAM_INBOX,
        from: "Dallty <hello@dallty.com>",
        subject: `${p.title}: ${p.about}`,
        html,
        text,
        tag: p.once.split(":")[0],
        idempotencyKey: p.once,
      });
    const first = await send();
    const result = first.sent ? first : await send();
    if (!result.sent) console.error("[team] email not sent", p.once, result.reason);
  } catch (error) {
    console.error("[team] email not sent", p.once, error);
  }
}

export const safe = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function teamPage(p: {
  title: string;
  notices?: string[];
  rows?: (readonly [name: string, value: string | null | undefined])[];
  /** Already safe HTML: buttons and photos. */
  html?: string;
  status?: number;
}) {
  const notices = (p.notices ?? [])
    .filter(Boolean)
    .map((text) => `<p class="n" role="status">${safe(text)}</p>`);
  const rows = (p.rows ?? [])
    .filter(([, value]) => value)
    .map(([name, value]) => `<div><dt>${safe(name)}</dt><dd>${safe(value)}</dd></div>`);
  return new Response(
    `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Dallty</title><style>
body{font:17px/1.5 system-ui,sans-serif;max-width:28rem;margin:0 auto;padding:24px 16px;color:#10231c;background:#fbfbf8}
h1{font-size:26px;line-height:1.2;margin:0 0 16px}dl{background:#fff;border:1px solid #dfe3da;border-radius:20px;padding:4px 18px;margin:0 0 16px}
dl div{display:flex;justify-content:space-between;gap:16px;padding:12px 0;border-top:1px solid #eceee8}dl div:first-child{border:0}dt{color:#5b6a63}dd{margin:0;font-weight:600;text-align:end;overflow-wrap:anywhere}
.b{display:block;box-sizing:border-box;width:100%;padding:15px;border-radius:16px;border:1px solid #cfd5ca;background:#fff;font:600 17px system-ui,sans-serif;color:inherit;text-align:center;text-decoration:none;cursor:pointer}
.y{background:#c5e938;border-color:#c5e938}form{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:12px}textarea{grid-column:1/-1;font:inherit;padding:12px;border-radius:16px;border:1px solid #cfd5ca}.n{background:#ffe08a;border-radius:16px;padding:16px;font-weight:600}img{max-width:100%;border-radius:16px;margin-bottom:12px}
</style><h1>${safe(p.title)}</h1>${notices.join("")}${rows.length ? `<dl>${rows.join("")}</dl>` : ""}${p.html ?? ""}</html>`,
    {
      status: p.status ?? 200,
      headers: {
        "content-type": "text/html; charset=utf-8",
        "cache-control": "no-store",
        "referrer-policy": "no-referrer",
      },
    },
  );
}

/**
 * Runs a team page: checks the link first, so that guessing never uses up the team's own tries,
 * then hands over. Opening a page changes nothing (mail programs open links by themselves): only
 * its buttons, a POST, do.
 */
export async function serveTeamPage(
  purpose: string,
  request: Request,
  show: (id: string, form: FormData | null) => Promise<Response>,
): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const id = query.get("id") ?? "";
  try {
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error("TEAM_LINK_WRONG");
    assertTeamKey(purpose, id, Number(query.get("until")), query.get("key") ?? "");
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
    await assertRateLimit(supabaseAdmin, `${purpose}:${id}`, 60, 10);
    return await show(id, request.method === "POST" ? await request.formData() : null);
  } catch (error) {
    if (error instanceof Error && error.message === "TEAM_LINK_WRONG") {
      return teamPage({ title: "This link does not work, or is too old.", status: 404 });
    }
    console.error(`[${purpose}]`, id, error);
    return teamPage({ title: "Something went wrong. Try again in a minute.", status: 500 });
  }
}
