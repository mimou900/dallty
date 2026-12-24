import * as React from "react";
import { render } from "@react-email/render";

import {
  getEmailProvider,
  type SendEmailResult,
} from "@/features/notifications/server/email-provider";
import type { Lang } from "@/lib/i18n";
import type { NamespaceKeyMap } from "@/lib/i18n/keys.gen";
import { getEmailNamespace, tEmail } from "./i18n";
import { CodeEmail, MessageEmail } from "./message";

// Server-only: reads RESEND_API_KEY via getEmailProvider(). Never import from client components.

const SITE = "https://www.dallty.com";

/** Every email there is: a block of locales/<lang>/emails.json with a subject. */
export type EmailKey =
  Extract<NamespaceKeyMap["emails"], `${string}.subject`> extends infer K
    ? K extends `${infer Name}.subject`
      ? Name
      : never
    : never;

const WAIT = /pending|waitlist_slot_open|staff_invite|business_rejected/;
const STOP = /cancelled|request_refused|no_show|suspended/;
const PLAIN = /^(auth|changed|staff)_/;

function toneOf(key: EmailKey) {
  if (WAIT.test(key)) return "wait";
  if (STOP.test(key)) return "stop";
  return PLAIN.test(key) ? "plain" : "good";
}

export type Email = {
  key: EmailKey;
  lang: Lang;
  vars?: Record<string, string | number>;
  code?: string;
  /** A path on the site, or a full address. */
  ctaUrl?: string;
  quote?: string;
};

export async function renderEmail({ key, lang, vars, code, ctaUrl, quote }: Email) {
  const dict = await getEmailNamespace(lang);
  const block = dict[key] as Record<string, string> | undefined;
  const all = code ? { ...vars, code } : vars;
  const say = (part: string) =>
    block?.[part] ? tEmail(dict, `${key}.${part}` as NamespaceKeyMap["emails"], all) : undefined;

  const element = React.createElement(code ? CodeEmail : MessageEmail, {
    lang,
    tone: toneOf(key),
    heading: say("heading") ?? "Dallty",
    body: say("body") ?? "",
    footer: tEmail(dict, "footer"),
    code,
    quote,
    when:
      vars?.date && vars.time ? { date: String(vars.date), time: String(vars.time) } : undefined,
    cta: say("cta"),
    ctaUrl: ctaUrl && new URL(ctaUrl, SITE).href,
    note: say("note"),
  });
  const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);
  return { subject: say("subject") ?? "Dallty", html, text };
}

/**
 * Renders and sends one email. An unset provider or a failed send comes back as
 * `{ sent: false }`, never as an error, so a booking cannot fail because of its email.
 */
export async function sendEmail(
  to: string,
  email: Email,
  /** Dedupes retries of the same logical send. */
  idempotencyKey: string = crypto.randomUUID(),
): Promise<SendEmailResult> {
  return getEmailProvider().send({
    to,
    // Codes leave from their own address, so other emails can never drag them down.
    from: email.code ? "Dallty <login@dallty.com>" : "Dallty <hello@dallty.com>",
    ...(await renderEmail(email)),
    tag: email.key,
    idempotencyKey,
  });
}
