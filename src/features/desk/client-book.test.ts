import { describe, expect, it } from "vitest";

import { clientBook, clientTags, type Visit } from "./client-book";

const NOW = Date.parse("2026-06-15T12:00:00Z");
const visit = (over: Partial<Visit>): Visit => ({
  customer_id: "a",
  customer_phone: null,
  service_id: "cut",
  staff_id: "sam",
  starts_at: "2026-06-01T10:00:00+00:00",
  status: "completed",
  total_price: 1000,
  ...over,
});

describe("clientBook", () => {
  it("counts what happened, not what is still to come", () => {
    const book = clientBook(
      [
        visit({}),
        visit({ starts_at: "2026-05-01T10:00:00+00:00", service_id: "beard", total_price: 500 }),
        visit({ starts_at: "2026-04-01T10:00:00+00:00", service_id: "beard" }),
        visit({ status: "cancelled" }),
        visit({ status: "no_show" }),
        visit({ status: "confirmed", starts_at: "2026-07-01T10:00:00+00:00" }),
        visit({ status: "pending", starts_at: "2026-06-20T10:00:00+00:00" }),
      ],
      NOW,
    );
    expect(book.get("a")).toMatchObject({
      visits: 3,
      upcoming: 2,
      cancelled: 1,
      noShows: 1,
      spent: 2500,
      firstVisit: "2026-04-01T10:00:00+00:00",
      lastVisit: "2026-06-01T10:00:00+00:00",
      nextVisit: "2026-06-20T10:00:00+00:00",
      serviceId: "beard",
      staffId: "sam",
    });
  });

  it("knows people without an account by their phone, and skips nameless rows", () => {
    const book = clientBook(
      [
        visit({ customer_id: null, customer_phone: "+213541", customer_name: "Lina" }),
        visit({ customer_id: null, customer_phone: "+213541" }),
        visit({ customer_id: null }),
      ],
      NOW,
    );
    expect(book.size).toBe(1);
    expect(book.get("+213541")).toMatchObject({ visits: 2, name: "Lina" });
  });

  it("a request nobody answered is not a visit", () => {
    expect(clientBook([visit({ status: "pending" })], NOW).get("a")?.visits).toBe(0);
  });
});

describe("clientTags", () => {
  it.each([
    [{ visits: 0, noShows: 0, cancelled: 0 }, ["new"]],
    [{ visits: 1, noShows: 0, cancelled: 0 }, []],
    [{ visits: 3, noShows: 0, cancelled: 1 }, ["regular"]],
    [{ visits: 12, noShows: 2, cancelled: 0 }, ["loyal", "absent"]],
    [{ visits: 0, noShows: 2, cancelled: 0 }, ["absent"]],
    [{ visits: 1, noShows: 0, cancelled: 4 }, ["cancels"]],
  ])("%o", (stats, tags) => expect(clientTags(stats)).toEqual(tags));
});
