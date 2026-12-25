const DAY = 86_400_000;
/** A smaller plan can only be paid for this close to the end of a bigger one. */
export const RENEW_DAYS = 7;

export type PlanState = {
  plan_key: string;
  status: string;
  current_period_start: string;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  plan: { monthly_price: number; grace_period_days: number } | null;
};

/** Whole days until the plan ends, negative once it has. Null for a plan without an end. */
export function daysLeft(sub: Pick<PlanState, "current_period_end">, now = Date.now()) {
  if (!sub.current_period_end) return null;
  return Math.ceil((Date.parse(sub.current_period_end) - now) / DAY);
}

/** Not paid, and the days of grace are over: clients can no longer book. A free plan never ends. */
export function planIsOver(sub: PlanState, now = Date.now()): boolean {
  if (!sub.plan || Number(sub.plan.monthly_price) <= 0) return false;
  if (sub.status === "canceled") return true;
  // A nightly job writes "expired" as soon as a trial ends: the days of grace still count.
  if (!sub.current_period_end) return sub.status === "expired";
  const grace = sub.cancel_at_period_end ? 0 : sub.plan.grace_period_days;
  return Date.parse(sub.current_period_end) + grace * DAY < now;
}

const add = (from: Date, months: number) => {
  const to = new Date(from);
  to.setUTCMonth(to.getUTCMonth() + months);
  // 31 January and a month is the last day of February, not the 3rd of March.
  if (to.getUTCDate() !== from.getUTCDate()) to.setUTCDate(0);
  return to;
};

/** The small price of the first months, paid at once. Only for a salon that never paid a plan. */
export type Intro = { price: number; months: number };

export function introOf(plan: {
  intro_price?: number | null;
  intro_months?: number | null;
}): Intro | null {
  const price = Number(plan.intro_price ?? 0);
  const months = Number(plan.intro_months ?? 0);
  return price > 0 && months > 0 ? { price, months } : null;
}

/** Free days said in months when they are whole months. */
export const freeMonthsOf = (days: number) => (days > 0 && days % 30 === 0 ? days / 30 : null);

export type OnlineBookings = { used: number; allowed: number | null };

/** How much of its online bookings a salon has left this month. Null when there is no limit. */
export function roomOf({ used, allowed }: OnlineBookings): "free" | "near" | "full" | null {
  if (allowed === null) return null;
  if (used >= allowed) return "full";
  return used >= allowed * 0.8 ? "near" : "free";
}

/** "−94 %": never rounded up, so it never says more than what is saved. */
export const lessBy = (now: number, usual: number) => Math.floor((1 - now / usual) * 100);

/** The offer said once for every plan: the smallest price, and whether it is the same for all. */
export function offerOf(
  plans: Parameters<typeof introOf>[0][],
): (Intro & { same: boolean }) | null {
  const all = plans.map(introOf);
  const offers = all.filter((one) => one !== null).sort((a, b) => a.price - b.price);
  if (!offers.length) return null;
  const [best] = offers;
  const same = all.every((one) => one?.price === best.price && one.months === best.months);
  return { ...best, same };
}

export type PlanQuote = {
  amount: number;
  credit: number;
  start: string;
  end: string;
  intro: Intro | null;
};

/**
 * What a plan costs now and which days it pays for. Free days and paid days are never lost: the
 * same plan starts where the last one ends, and a bigger one starts today with the unused days
 * of the smaller one taken off. Null when a smaller plan has to wait for the end.
 */
export function quotePlan(
  sub: PlanState,
  to: { plan_key: string; monthly_price: number; yearly_price: number },
  interval: "monthly" | "yearly",
  /** The last amount paid and the days it covers. Null during the trial. */
  paid: { amount: number; period_start: string; period_end: string } | null,
  now = new Date(),
  offer: Intro | null = null,
): PlanQuote | null {
  const intro = paid || interval === "yearly" ? null : offer;
  const months = interval === "yearly" ? 12 : (intro?.months ?? 1);
  const price = intro
    ? intro.price * intro.months
    : Number(interval === "yearly" ? to.yearly_price : to.monthly_price);
  const end = sub.current_period_end ? new Date(sub.current_period_end) : now;
  const running = end > now && (sub.status === "active" || sub.status === "trialing");
  const keep = running && (sub.status === "trialing" || to.plan_key === sub.plan_key);
  if (keep || !running || !paid) {
    const start = running ? end : now;
    return {
      amount: price,
      credit: 0,
      start: start.toISOString(),
      end: add(start, months).toISOString(),
      intro,
    };
  }
  if (Number(to.monthly_price) < Number(sub.plan?.monthly_price ?? 0)) {
    if (end.getTime() - now.getTime() > RENEW_DAYS * DAY) return null;
    return {
      amount: price,
      credit: 0,
      start: end.toISOString(),
      end: add(end, months).toISOString(),
      intro,
    };
  }
  const from = Date.parse(paid.period_start);
  const until = Date.parse(paid.period_end);
  const left = Math.min(1, Math.max(0, (until - now.getTime()) / (until - from)));
  const credit = Math.min(Math.floor(paid.amount * left), price - 1);
  return {
    amount: price - credit,
    credit,
    start: now.toISOString(),
    end: add(now, months).toISOString(),
    intro,
  };
}
