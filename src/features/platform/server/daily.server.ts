import type { Db } from "@/integrations/supabase/db";
import { formatInTimezone } from "@/lib/countries";
import { userLang } from "@/features/notifications/email-templates/lang.server";
import { sendEmail } from "@/features/notifications/email-templates/send-email";
import { processNotificationOutbox } from "@/features/notifications/server/notification-engine.server";
import { weeklyRun } from "@/features/payments/server/payout-runs.server";
import { emailTeam, teamLink } from "@/features/platform/server/team.server";
import { daysLeft } from "@/features/subscriptions/plan-days";
import { settleTopup } from "@/features/subscriptions/server/balance.server";
import {
  readOnlineBookings,
  tellAboutLimit,
} from "@/features/subscriptions/server/online-limit.server";
import { settlePlanBill } from "@/features/subscriptions/server/plan-bills.server";

/** The email about the weekly payment, again every day until it is paid. */
async function payouts(db: Db) {
  const run = await weeklyRun(db);
  if (run?.status !== "waiting") return;
  const salons = run.salon_payouts.filter((p) => p.status === "waiting");
  await emailTeam({
    tone: "wait",
    title: "Pay your salons",
    about: `${Number(run.total).toLocaleString("en")} DA`,
    body: "One card payment sends every salon its money for the week.",
    lines: salons.map((p) => `${p.businesses?.name}: ${Number(p.amount).toLocaleString("en")} DA`),
    button: { label: "See and pay", url: teamLink("weekly-payouts", run.id) },
    once: `payouts:${run.id}:${new Date().toISOString().slice(0, 10)}`,
  });
}

/** Someone who paid their plan and closed the page before coming back. */
async function planBills(db: Db) {
  const { data } = await db.from("plan_bills").select("id").eq("status", "created").limit(50);
  for (const bill of data ?? []) {
    await settlePlanBill(db, bill.id).catch((error: unknown) =>
      console.error("[daily] plan bill", bill.id, error),
    );
  }
}

/** The same for money put on a salon's balance. */
async function topups(db: Db) {
  const { data } = await db.from("balance_topups").select("id").eq("status", "created").limit(50);
  for (const topup of data ?? []) {
    await settleTopup(db, topup.id).catch((error: unknown) =>
      console.error("[daily] balance", topup.id, error),
    );
  }
}

/** A week and three days before a plan ends, and on the day. */
async function planReminders(db: Db) {
  const day = 86_400_000;
  const { data, error } = await db
    .from("business_subscriptions")
    .select(
      "id, current_period_end, subscription_plans(monthly_price), businesses(name, business_email, owner_id, timezone)",
    )
    // A nightly job may already have marked it as ended.
    .in("status", ["trialing", "active", "past_due", "expired"])
    .eq("cancel_at_period_end", false)
    .gte("current_period_end", new Date(Date.now() - day).toISOString())
    .lte("current_period_end", new Date(Date.now() + 8 * day).toISOString());
  if (error) throw new Error(error.message);
  for (const sub of data) {
    const left = daysLeft(sub);
    const salon = sub.businesses;
    if ((left !== 7 && left !== 3 && left !== 0) || !sub.current_period_end) continue;
    if (!salon?.business_email || !salon.owner_id) continue;
    if (!Number(sub.subscription_plans?.monthly_price)) continue;
    const lang = await userLang(db, salon.owner_id);
    await sendEmail(
      salon.business_email,
      {
        key: left ? "plan_ending" : "plan_ended",
        lang,
        vars: {
          business: salon.name,
          left: left ?? 0,
          day: formatInTimezone(
            sub.current_period_end,
            salon.timezone,
            { weekday: "long", day: "numeric", month: "long" },
            lang,
          ),
        },
        ctaUrl: "/admin/billing",
      },
      `plan:${sub.id}:${left}:${sub.current_period_end}`,
    );
  }
}

/** Salons in their free months that used most of this month's online bookings. */
async function onlineLimits(db: Db) {
  const { data, error } = await db
    .from("business_subscriptions")
    .select("business_id")
    .eq("status", "trialing")
    .gte("current_period_end", new Date().toISOString());
  if (error) throw new Error(error.message);
  for (const { business_id: id } of data) {
    const online = await readOnlineBookings(db, id);
    if (online) await tellAboutLimit(db, id, online);
  }
}

async function forgetPauses(db: Db) {
  const before = new Date(Date.now() - 60 * 86_400_000).toISOString();
  await db.from("booking_pauses").delete().lt("created_at", before);
}

export async function runDailyJobs(db: Db) {
  const jobs = {
    planBills,
    topups,
    payouts,
    planReminders,
    onlineLimits,
    forgetPauses,
    emails: processNotificationOutbox,
  };
  for (const [name, job] of Object.entries(jobs)) {
    try {
      await job(db);
    } catch (error) {
      console.error(`[daily] ${name}`, error);
    }
  }
}
