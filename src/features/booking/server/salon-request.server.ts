import { createHmac, timingSafeEqual } from "node:crypto";

import { createElement } from "react";
import { render } from "@react-email/render";

import type { Db } from "@/integrations/supabase/db";
import { userLang } from "@/features/notifications/email-templates/lang.server";
import { sendEmail } from "@/features/notifications/email-templates/send-email";
import { MessageEmail } from "@/features/notifications/email-templates/message";
import { getEmailProvider } from "@/features/notifications/server/email-provider";
import { formatInTimezone, formatMoney } from "@/lib/countries";
import type { Lang } from "@/lib/i18n";
import { sanitizeDbError } from "@/lib/server/db-error.server";

/**
 * Requests at salons we list that have not joined. Nobody there can answer on Dallty, so the
 * Dallty team gets an email, calls the salon, and says yes or no from the link in that email.
 */
const TEAM_INBOX = "developer@dallty.com";
const SITE = "https://www.dallty.com";

const PROVIDER_NAME: Record<string, string> = { slickpay: "SlickPay", stripe: "Stripe" };

/** The link works without signing in, so it carries a proof only the server can make. */
export function requestKey(bookingId: string): string {
  const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!secret) throw new Error("REQUEST_LINK_OFF");
  return createHmac("sha256", secret).update(`salon-request:${bookingId}`).digest("base64url");
}

function assertKey(bookingId: string, key: string) {
  const expected = Buffer.from(requestKey(bookingId));
  const given = Buffer.from(key);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new Error("REQUEST_NOT_FOUND");
  }
}

async function readRequest(db: Db, bookingId: string) {
  const { data: booking, error } = await db
    .from("bookings")
    .select(
      "id, business_id, reference, status, starts_at, total_price, customer_id, businesses(name, phone, slug, currency, timezone, owner_id), services(name), staff(full_name)",
    )
    .eq("id", bookingId)
    .maybeSingle();
  if (error) throw new Error(sanitizeDbError(error));
  if (!booking?.businesses) throw new Error("REQUEST_NOT_FOUND");

  const [{ data: payments, error: payError }, { data: person }, account] = await Promise.all([
    db
      .from("payments")
      .select("received_amount, provider")
      .eq("booking_id", bookingId)
      .in("status", ["paid", "partially_paid"])
      .not("provider", "is", null),
    booking.customer_id
      ? db.from("profiles").select("full_name, phone").eq("id", booking.customer_id).maybeSingle()
      : { data: null },
    booking.customer_id ? db.auth.admin.getUserById(booking.customer_id) : null,
  ]);
  if (payError) throw new Error(sanitizeDbError(payError));

  const salon = booking.businesses;
  return {
    id: booking.id,
    businessId: booking.business_id,
    customerId: booking.customer_id,
    reference: booking.reference,
    status: booking.status as string,
    startsAt: booking.starts_at,
    price: Number(booking.total_price),
    currency: salon.currency ?? "DZD",
    timezone: salon.timezone,
    joined: Boolean(salon.owner_id),
    salon: salon.name,
    salonSlug: salon.slug,
    salonPhone: salon.phone,
    service: booking.services?.name ?? "",
    person: booking.staff && booking.staff.full_name !== salon.name ? booking.staff.full_name : "",
    client: person?.full_name ?? "",
    clientPhone: person?.phone ?? "",
    clientEmail: account?.data.user?.email ?? "",
    /** Paid online, so only Dallty can send it back. */
    paid: (payments ?? []).reduce((sum, row) => sum + Number(row.received_amount), 0),
    paidWith: [
      ...new Set((payments ?? []).map((row) => PROVIDER_NAME[row.provider ?? ""] ?? row.provider)),
    ].join(", "),
  };
}

export type SalonRequest = Awaited<ReturnType<typeof readRequest>>;

export function whenOf(request: SalonRequest, lang: Lang = "en") {
  const say = (options: Intl.DateTimeFormatOptions) =>
    formatInTimezone(request.startsAt, request.timezone, options, lang);
  return {
    date: say({ weekday: "short", day: "numeric", month: "short" }),
    time: say({ hour: "2-digit", minute: "2-digit", hour12: false }),
  };
}

/** Written here, in English, and not in `locales`: those files can be read by anyone. */
const TEAM_TEXT = {
  request_new: {
    tone: "wait",
    title: "Call this salon",
    body: "Someone wants to book. Call the salon, then answer from the button.",
  },
  request_paid: {
    tone: "wait",
    title: "Paid online, still to confirm",
    body: "Call the salon, then answer from the button. If it says no, send the money back.",
  },
  request_cancelled: {
    tone: "stop",
    title: "The client cancelled",
    body: "Nothing was paid online. If you already called the salon, tell it.",
  },
  request_paid_cancelled: {
    tone: "stop",
    title: "Send the money back",
    body: "This appointment will not happen and was paid online.",
  },
} as const;

type TeamEmail = keyof typeof TEAM_TEXT;

/** Tells the team. Never throws: a booking or a payment must not fail because of an email. */
export async function tellDallty(db: Db, bookingId: string, key: TeamEmail) {
  try {
    const request = await readRequest(db, bookingId);
    const money = (amount: number) => formatMoney(amount, request.currency, "en");
    const { tone, title, body } = TEAM_TEXT[key];
    const link = `${SITE}/auth/salon-request?id=${bookingId}&key=${requestKey(bookingId)}`;
    const element = createElement(MessageEmail, {
      lang: "en",
      tone,
      heading: title,
      body,
      footer: "Dallty team only. Do not forward: the button works without signing in.",
      when: whenOf(request),
      quote: [
        `Salon: ${request.salon}, ${request.salonPhone ?? "no phone"}`,
        [request.service, request.person, request.price ? money(request.price) : "no price"]
          .filter(Boolean)
          .join(", "),
        `Client: ${[request.client, request.clientPhone, request.clientEmail].filter(Boolean).join(", ")}`,
        request.paid ? `Paid: ${money(request.paid)} with ${request.paidWith}` : "Not paid online",
        `Reference: ${request.reference}`,
      ].join("\n"),
      cta: request.joined ? undefined : "Open the request",
      ctaUrl: request.joined ? undefined : link,
    });
    const [html, text] = await Promise.all([render(element), render(element, { plainText: true })]);
    const send = () =>
      getEmailProvider().send({
        to: TEAM_INBOX,
        from: "Dallty <hello@dallty.com>",
        subject: `${title}: ${request.salon}`,
        html,
        text,
        tag: key,
        // The same key both times, so a slow first answer never makes two emails.
        idempotencyKey: `${key}:${bookingId}`,
      });
    const first = await send();
    const result = first.sent ? first : await send();
    if (!result.sent) console.error("[requests] team email not sent", bookingId, result.reason);
  } catch (error) {
    console.error("[requests] team email not sent", bookingId, error);
  }
}

/** What the page behind the link shows. */
export async function openRequest(db: Db, bookingId: string, key: string) {
  assertKey(bookingId, key);
  return readRequest(db, bookingId);
}

/** The salon answered on the phone. Writes it down and tells the client. */
export async function answerRequest(db: Db, bookingId: string, key: string, yes: boolean) {
  assertKey(bookingId, key);
  const request = await readRequest(db, bookingId);
  if (request.joined || request.status !== "pending") throw new Error("REQUEST_CLOSED");

  const status = yes ? "confirmed" : "cancelled";
  const { data: changed, error } = await db
    .from("bookings")
    .update({ status })
    .eq("id", bookingId)
    .eq("status", "pending")
    .select("id");
  if (error) throw new Error(sanitizeDbError(error));
  if (!changed?.length) throw new Error("REQUEST_CLOSED");

  await db.from("booking_status_history").insert({
    booking_id: bookingId,
    business_id: request.businessId,
    from_status: "pending",
    to_status: status,
    actor_role: "system",
    reason: "The salon answered Dallty by phone",
  });

  if (!request.clientEmail || !request.customerId) return { told: false };
  const lang = await userLang(db, request.customerId);
  const result = await sendEmail(
    request.clientEmail,
    {
      key: yes
        ? "booking_confirmed"
        : request.paid > 0
          ? "request_refused_paid"
          : "request_refused",
      lang,
      vars: {
        business: request.salon,
        service: request.service,
        amount: formatMoney(request.paid, request.currency, lang),
        ...whenOf(request, lang),
      },
      ctaUrl: yes ? `/bookings?open=${bookingId}` : "/search",
    },
    `request_${status}:${bookingId}`,
  );
  if (!result.sent) console.error("[requests] client email not sent", bookingId, result.reason);
  return { told: result.sent };
}

/** The client cancelled. The team only hears of it when there is a call or a refund to make. */
export async function tellCancelled(db: Db, bookingId: string, userId: string) {
  const request = await readRequest(db, bookingId);
  if (request.customerId !== userId || request.status !== "cancelled") return;
  if (request.paid > 0) await tellDallty(db, bookingId, "request_paid_cancelled");
  else if (!request.joined) await tellDallty(db, bookingId, "request_cancelled");
}
