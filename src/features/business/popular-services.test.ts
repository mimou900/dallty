import { describe, expect, it } from "vitest";

import { groupServices, type ProfileService } from "./components/profile-kit";
import { byPopularity } from "./popular-services";

const service = (id: string, category: string, price = 100): ProfileService => ({
  id,
  name: id,
  description: null,
  category,
  duration_minutes: 30,
  price,
  discount_price: null,
});
const list = [
  service("cut", "hair"),
  service("colour", "hair"),
  service("manicure", "nails"),
  service("gel", "nails"),
  service("wax", "waxing"),
];
const ids = (popular: string[]) =>
  groupServices(byPopularity(list, popular)).map(([type, all]) => [type, ...all.map((s) => s.id)]);

describe("most booked first", () => {
  it("puts the most booked service, and its type, on top", () => {
    expect(ids(["wax", "gel"])).toEqual([
      ["waxing", "wax"],
      ["nails", "gel", "manicure"],
      ["hair", "cut", "colour"],
    ]);
  });

  it("keeps the usual order until there are bookings", () => {
    expect(ids([]).map(([type]) => type)).toEqual(["hair", "nails", "waxing"]);
  });
});
