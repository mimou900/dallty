import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

/**
 * SlickPay and Stripe call here when something happened to a payment. What they say is not
 * used: it only makes us ask them, with our own key. So there is no signature to check, and
 * anyone else calling can do no more than make us look.
 *
 * SlickPay gets the bill in the address, `plan` for a salon paying its own plan. Stripe sends the same address for every payment and
 * names the bill in its message (events `checkout.session.completed`).
 */
export const Route = createFileRoute("/auth/payment-update")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const query = new URL(request.url).searchParams;
        const plan = query.get("plan");
        let bill: unknown = plan ?? query.get("bill");
        if (!bill) {
          const body = (await request.json().catch(() => null)) as {
            data?: { object?: { client_reference_id?: unknown } };
          } | null;
          bill = body?.data?.object?.client_reference_id;
        }
        const id = z.string().uuid().safeParse(bill);
        // Another payment of the same Stripe account. Nothing to do, and no reason to call again.
        if (!id.success) return new Response("ignored");
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { assertRateLimit } = await import("@/lib/server/rate-limit.server");
        const { settle } = await import("@/features/payments/server/online-payment.server");
        const { settlePlanBill } =
          await import("@/features/subscriptions/server/plan-bills.server");
        try {
          await assertRateLimit(supabaseAdmin, `payment_update:${id.data}`, 30, 10);
          await (plan ? settlePlanBill : settle)(supabaseAdmin, id.data);
        } catch (error) {
          if (error instanceof Error && error.message === "PAYMENT_NOT_FOUND")
            return new Response("ignored");
          console.error("[payment-update]", id.data, error);
          // They try again later.
          return new Response("try again", { status: 500 });
        }
        return new Response("ok");
      },
    },
  },
});
