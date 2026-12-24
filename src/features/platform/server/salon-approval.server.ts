import type { Db } from "@/integrations/supabase/db";
import { userLang } from "@/features/notifications/email-templates/lang.server";
import { emailTeam, teamLink } from "@/features/platform/server/team.server";
import { notifyBusinessStatus } from "@/features/business/server/business-status-email.server";
import { logSecurityEvent } from "@/lib/server/security-event.server";
import { sanitizeDbError } from "@/lib/server/db-error.server";

/** A salon asked to be shown. It stays out of the search until the team says yes. */
export async function readSalon(db: Db, businessId: string) {
  const [{ data: salon, error }, { count: services }, { count: team }] = await Promise.all([
    db
      .from("businesses")
      .select(
        "id, name, slug, owner_id, status, marketplace_status, submitted_at, categories, description, address, area, city, phone, business_email, logo_url, cover_url, latitude, longitude, instagram_url, website_url",
      )
      .eq("id", businessId)
      .single(),
    db
      .from("services")
      .select("id", { count: "exact", head: true })
      .eq("business_id", businessId)
      .eq("is_active", true),
    db
      .from("staff")
      .select("id", { count: "exact", head: true })
      .eq("business_id", businessId)
      .eq("is_active", true),
  ]);
  if (error) throw new Error(sanitizeDbError(error));
  return { ...salon, services: services ?? 0, team: team ?? 0 };
}

export async function tellTeamSalonWaiting(db: Db, businessId: string) {
  const salon = await readSalon(db, businessId);
  // A suspended salon comes back only from the team's own admin page.
  if (salon.marketplace_status !== "pending_review" || salon.status === "suspended") return;
  await emailTeam({
    tone: "wait",
    title: "New salon to approve",
    about: salon.name,
    body: "It is not shown to clients yet. We promised an answer in less than 24 hours.",
    lines: [
      `${salon.name}, ${[salon.area, salon.city].filter(Boolean).join(", ")}`,
      `Phone: ${salon.phone ?? "none"}`,
      `${salon.services} services, ${salon.team} people`,
    ],
    button: { label: "See and answer", url: teamLink("salon-approval", businessId) },
    // It may be refused, corrected and sent again.
    once: `salon_waiting:${businessId}:${salon.submitted_at ?? ""}`,
  });
}

export async function answerSalon(
  db: Db,
  businessId: string,
  yes: boolean,
  note: string,
  ip: string,
) {
  const status = yes ? "approved" : "rejected";
  const { data: changed, error } = await db
    .from("businesses")
    .update({
      status,
      marketplace_status: status,
      marketplace_note: note || null,
      reviewed_at: new Date().toISOString(),
      reviewed_by: null,
    })
    .eq("id", businessId)
    .eq("marketplace_status", "pending_review")
    .neq("status", "suspended")
    .select("id, name, business_email, owner_id")
    .maybeSingle();
  if (error) throw new Error(sanitizeDbError(error));
  if (!changed) return false;
  // Nobody signs in on that page, so the line says how the answer came instead of who gave it.
  await logSecurityEvent(db, {
    actorId: null,
    action: `marketplace.${status}`,
    targetType: "salon",
    targetId: businessId,
    businessId,
    ip,
    riskLevel: "medium",
    outcome: "success",
    details: { via: "team email link", note },
  });
  await notifyBusinessStatus({
    to: changed.business_email,
    businessName: changed.name,
    businessId,
    status,
    note: note || undefined,
    lang: changed.owner_id ? await userLang(db, changed.owner_id) : "fr",
  });
  return true;
}
