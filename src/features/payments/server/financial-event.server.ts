import type { Db } from "@/integrations/supabase/db";

/** Emits a notification-engine domain event (Project 07). Never throws — a notification
 * failure must never roll back a financial transaction that already committed (brief §80 of
 * Project 07, same principle as notifyBusinessStatus's "never throws" in Project 02).
 *
 * `dedupeKey` is threaded into `emit_notification_event`'s own `_dedupe_key` param, which
 * already enforces a real `ON CONFLICT (dedupe_key) ... DO NOTHING` at the DB level — that
 * protection existed but was never engaged, since every call site here previously passed
 * `null`. Callers should key on something that's freshly unique per real event (a row id
 * generated once for this specific occurrence), never on something that would collide across
 * two genuinely separate events. */
export async function emitFinancialEvent(
  supabaseAdmin: Db,
  params: {
    eventType: "payment_received" | "refund_completed" | "extra_service_added";
    businessId: string;
    bookingId: string | null;
    paymentId: string | null;
    actorId: string;
    payload: Record<string, unknown>;
    dedupeKey: string;
  },
) {
  try {
    await supabaseAdmin.rpc("emit_notification_event", {
      _event_type: params.eventType,
      _business_id: params.businessId,
      _booking_id: params.bookingId as never,
      _payment_id: params.paymentId as never,
      _actor_id: params.actorId,
      _payload: params.payload as never,
      _dedupe_key: params.dedupeKey,
    });
  } catch (error) {
    console.error("[financial] emitFinancialEvent failed", error);
  }
}
