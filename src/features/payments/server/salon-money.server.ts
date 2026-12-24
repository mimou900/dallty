import type { Db } from "@/integrations/supabase/db";
import { sanitizeDbError } from "@/lib/server/db-error.server";
import { notThereYet } from "@/features/payments/server/money-settings.server";

/**
 * What Dallty holds for a salon, in dinars: `ready` to be sent, and `coming` once the
 * appointments took place. Null while the database does not know about it yet.
 */
export async function readSalonMoney(db: Db, businessId: string) {
  const { data, error } = await db.rpc("salon_money", { _business_id: businessId });
  if (notThereYet(error)) return null;
  if (error) throw new Error(sanitizeDbError(error));
  return { ready: Number(data[0]?.ready ?? 0), coming: Number(data[0]?.coming ?? 0) };
}
