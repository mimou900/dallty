/** What a salon knows about a client from their appointments, in one pass over all of them. */

export type ClientTag = "new" | "regular" | "loyal" | "absent" | "cancels";

export type Visit = {
  customer_id: string | null;
  customer_name?: string | null;
  customer_phone: string | null;
  service_id: string;
  staff_id: string;
  starts_at: string;
  status: string;
  total_price: number | null;
};

export type ClientStats = {
  /** Times they really came, or were due and nobody said otherwise. */
  visits: number;
  upcoming: number;
  cancelled: number;
  noShows: number;
  spent: number;
  firstVisit: string | null;
  lastVisit: string | null;
  nextVisit: string | null;
  serviceId: string | null;
  staffId: string | null;
  name: string | null;
};

/** People without an account are known by their phone number. */
export const clientKey = (b: Pick<Visit, "customer_id" | "customer_phone">) =>
  b.customer_id ?? b.customer_phone;

type Tally = ClientStats & { services: Map<string, number>; staff: Map<string, number> };

const most = (counts: Map<string, number>) =>
  [...counts].reduce<[string, number] | null>((a, b) => (a && a[1] >= b[1] ? a : b), null)?.[0] ??
  null;

export function clientBook(bookings: Visit[], now = Date.now()): Map<string, ClientStats> {
  const book = new Map<string, Tally>();
  for (const b of bookings) {
    const key = clientKey(b);
    if (!key) continue;
    let c = book.get(key);
    if (!c) {
      c = {
        visits: 0,
        upcoming: 0,
        cancelled: 0,
        noShows: 0,
        spent: 0,
        firstVisit: null,
        lastVisit: null,
        nextVisit: null,
        serviceId: null,
        staffId: null,
        name: null,
        services: new Map(),
        staff: new Map(),
      };
      book.set(key, c);
    }
    c.name ??= b.customer_name || null;
    if (b.status === "cancelled") c.cancelled += 1;
    else if (b.status === "no_show") c.noShows += 1;
    else if (b.status !== "completed" && Date.parse(b.starts_at) > now) {
      c.upcoming += 1;
      if (!c.nextVisit || b.starts_at < c.nextVisit) c.nextVisit = b.starts_at;
    } else if (b.status === "completed" || b.status === "confirmed") {
      c.visits += 1;
      c.spent += Number(b.total_price ?? 0);
      if (!c.lastVisit || b.starts_at > c.lastVisit) c.lastVisit = b.starts_at;
      if (!c.firstVisit || b.starts_at < c.firstVisit) c.firstVisit = b.starts_at;
      c.services.set(b.service_id, (c.services.get(b.service_id) ?? 0) + 1);
      c.staff.set(b.staff_id, (c.staff.get(b.staff_id) ?? 0) + 1);
    }
  }
  return new Map(
    [...book].map(([key, { services, staff, ...stats }]) => [
      key,
      { ...stats, serviceId: most(services), staffId: most(staff) },
    ]),
  );
}

/** The few words that help at the door. Never more than two. */
export function clientTags({
  visits,
  noShows,
  cancelled,
}: Pick<ClientStats, "visits" | "noShows" | "cancelled">): ClientTag[] {
  const tags: ClientTag[] = [];
  if (visits >= 10) tags.push("loyal");
  else if (visits >= 3) tags.push("regular");
  else if (visits === 0 && noShows === 0) tags.push("new");
  if (noShows >= 2) tags.push("absent");
  else if (cancelled >= 3 && cancelled > visits) tags.push("cancels");
  return tags;
}
