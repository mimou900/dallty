import { createFileRoute } from "@tanstack/react-router";
import { sendCodeBySms } from "@/features/notifications/server/verification-code";
import { isFromWhatsApp, undeliveredCodes } from "@/features/notifications/server/whatsapp-code";

/**
 * Meta reports here what happened to each WhatsApp message. When a sign-in code could not be
 * delivered, usually because the number has no WhatsApp, the same code goes out by SMS.
 *
 * https://developers.facebook.com/documentation/business-messaging/whatsapp/webhooks/create-webhook-endpoint
 */
export const Route = createFileRoute("/auth/whatsapp-webhook")({
  server: {
    handlers: {
      /** Meta checks once, when the address is entered, that it is really ours. */
      GET: ({ request }) => {
        const query = new URL(request.url).searchParams;
        const token = process.env["WHATSAPP_WEBHOOK_VERIFY_TOKEN"];
        const ok =
          token && query.get("hub.mode") === "subscribe" && query.get("hub.verify_token") === token;
        return ok
          ? new Response(query.get("hub.challenge"), { headers: { "Content-Type": "text/plain" } })
          : new Response("forbidden", { status: 403 });
      },

      POST: async ({ request }) => {
        const body = await request.text();
        if (!isFromWhatsApp(body, request.headers.get("x-hub-signature-256"))) {
          return new Response("signature verification failed", { status: 401 });
        }
        let codes;
        try {
          codes = undeliveredCodes(JSON.parse(body));
        } catch {
          return new Response("invalid JSON body", { status: 400 });
        }
        await Promise.all(
          codes.map(async ({ to, otp, errorCode }) => {
            const result = await sendCodeBySms(to, otp);
            // Never log the number or the code.
            console.log(
              `[whatsapp-webhook] not delivered (code ${errorCode ?? "unknown"}), SMS instead:`,
              result.sent ? "sent" : `${result.reason} ${result.error ?? ""}`,
            );
          }),
        );
        // Always "received": otherwise Meta repeats the report, and with it the SMS.
        return new Response("ok");
      },
    },
  },
});
