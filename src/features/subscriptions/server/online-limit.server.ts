import type { Db } from "@/integrations/supabase/db";
import { formatInTimezone } from "@/lib/countries";
import { userLang } from "@/features/notifications/email-templates/lang.server";
import { sendEmail } from "@/features/notifications/email-templates/send-email";
import { roomOf, type OnlineBookings } from "@/features/subscriptions/plan-days";

/** Bookings the site brought this month and how many it may bring. Null when nobody can tell. */
export async function readOnlineBookings(
  db: Db,
  businessId: string,
): Promise<OnlineBookings | null> {
  const { data, error } = await db.rpc("salon_online_bookings", { _business_id: businessId });
  return error ? null : (data?.[0] ?? null);
}

/** Tells the owner once a month that the limit is near, and once that it is reached. */
export async function tellAboutLimit(db: Db, businessId: string, online: OnlineBookings) {
  const room = roomOf(online);
  if (!room || room === "free") return;
  // Written down: this runs every day, and at every client turned away.
  const action = `online_limit.${room}`;
  const since = new Date();
  since.setUTCDate(1);
  const { count } = await db
    .from("admin_audit_log")
    .select("id", { count: "exact", head: true })
    .eq("business_id", businessId)
    .eq("action", action)
    .gte("created_at", since.toISOString().slice(0, 10));
  if (count) return;
  const { data: salon } = await db
    .from("businesses")
    .select("name, business_email, owner_id, timezone")
    .eq("id", businessId)
    .maybeSingle();
  if (!salon?.business_email || !salon.owner_id) return;
  const month = formatInTimezone(new Date().toISOString(), salon.timezone, {
    year: "numeric",
    month: "2-digit",
  });
  const { sent } = await sendEmail(
    salon.business_email,
    {
      key: room === "full" ? "plan_limit_full" : "plan_limit_near",
      lang: await userLang(db, salon.owner_id),
      vars: { business: salon.name, used: online.used, allowed: online.allowed ?? 0 },
      ctaUrl: "/admin/billing",
    },
    `online-limit:${businessId}:${room}:${month}`,
  );
  if (!sent) return;
  await db.from("admin_audit_log").insert({
    actor_id: salon.owner_id,
    action,
    target_type: "business",
    target_id: businessId,
    business_id: businessId,
    details: online,
  });
}

/** A client wants a time: refused when the salon's free months brought all they may this month. */
export async function assertRoomOnline(db: Db, businessId: string) {
  const online = await readOnlineBookings(db, businessId);
  if (!online || roomOf(online) !== "full") return;
  await tellAboutLimit(db, businessId, online).catch((error: unknown) =>
    console.error("[online limit]", businessId, error),
  );
  throw new Error("BUSINESS_FULL");
}
