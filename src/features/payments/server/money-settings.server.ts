import type { Db } from "@/integrations/supabase/db";
import { euroPrice, type EuroPrice } from "@/features/payments/euro";

/** The table or function is not in the database yet: the feature is simply not there. */
export function notThereYet(error: { code?: string } | null): boolean {
  return ["42P01", "42883", "42703", "PGRST202", "PGRST204", "PGRST205"].includes(
    error?.code ?? "",
  );
}

/** Null when prices are not changed into euros: the card then pays in dinars. */
export async function inEuros(db: Db, dinars: number): Promise<EuroPrice | null> {
  const { data, error } = await db
    .from("money_settings")
    .select("euro_client_rate, euro_salon_rate, card_fee_percent, card_fee_fixed")
    .maybeSingle();
  if (error && !notThereYet(error)) throw new Error("PAYMENT_BUSY");
  return data ? euroPrice(dinars, data) : null;
}
