import { describe, expect, it } from "vitest";

import { audienceOf, categorySuits, receives, sureFirst, withAudience } from "./audience";

describe("who a salon receives", () => {
  it("reads it from the types until the salon answers", () => {
    expect(audienceOf({ categories: ["Barbershop"] })).toBe("men");
    expect(audienceOf({ categories: ["Hair Salon", "Skincare"] })).toBe("women");
    expect(audienceOf({ categories: ["Hair Salon", "Barbershop"] })).toBe("both");
    expect(audienceOf({ categories: ["Spa", "Massage"], business_type: "Spa & wellness" })).toBe(
      null,
    );
  });

  it("believes the salon over its types", () => {
    expect(audienceOf({ amenities: ["wifi", "men_only"], categories: ["Hair Salon"] })).toBe("men");
    expect(audienceOf({ amenities: ["women_and_men"], categories: ["Barbershop"] })).toBe("both");
  });

  it("keeps one answer and the other amenities", () => {
    expect(withAudience(["wifi", "men_only"], "both")).toEqual(["wifi", "women_and_men"]);
    expect(withAudience(null, "women")).toEqual(["women_only"]);
  });

  it("never sends a client to a salon that does not receive them", () => {
    expect(receives("men", "women")).toBe(false);
    expect(receives("women", "men")).toBe(false);
    expect(receives("both", "men")).toBe(true);
    expect(receives(null, "women")).toBe(true);
    expect(receives("men", "all")).toBe(true);
  });

  it("puts sure answers first and hides the other side's categories", () => {
    const list = [{ audience: null }, { audience: "men" as const }];
    expect(sureFirst(list, "men")[0].audience).toBe("men");
    expect(sureFirst(list, "all")).toBe(list);
    expect(categorySuits("Barbershop", "women")).toBe(false);
    expect(categorySuits("Nail Salon", "men")).toBe(false);
    expect(categorySuits("Massage", "men")).toBe(true);
  });
});
