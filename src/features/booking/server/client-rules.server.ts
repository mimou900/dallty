import type { Db } from "@/integrations/supabase/db";
import type { DepositRule } from "@/features/booking/deposit";
import { notThereYet } from "@/features/payments/server/money-settings.server";

/**
 * How often a client cancelled or moved an appointment this month, how often is allowed, and
 * the deposit asked when it was too much or when they did not come. Null when we cannot tell:
 * then nothing is asked.
 */
export async function clientRules(db: Db, customerId: string, device?: string | null) {
  const { data, error } = await db.rpc("client_booking_rule", {
    _customer_id: customerId,
    ...(device && { _device_hash: device }),
  });
  if (error && !notThereYet(error)) console.error("[client-rules]", error.message);
  const row = data?.[0];
  if (!row) return null;
  const deposit: DepositRule | null =
    row.reason && row.deposit_until
      ? {
          reason: row.reason as DepositRule["reason"],
          until: row.deposit_until,
          percent: row.percent,
          minimum: Number(row.minimum),
        }
      : null;
  return { changes: row.changes, allowed: row.allowed, deposit };
}

/** The same for an appointment being made, whose device was remembered when its time was kept. */
export async function depositFor(db: Db, booking: { id: string; customer_id: string | null }) {
  if (!booking.customer_id) return null;
  const { data } = await db
    .from("booking_devices")
    .select("device_hash")
    .eq("booking_id", booking.id)
    .limit(1)
    .maybeSingle();
  return (await clientRules(db, booking.customer_id, data?.device_hash))?.deposit ?? null;
}
