import { describe, expect, it } from "vitest";

import { euroPrice } from "./euro";

const settings = {
  euro_client_rate: 280,
  euro_salon_rate: 270,
  card_fee_percent: 3.25,
  card_fee_fixed: 0.25,
};

describe("euroPrice", () => {
  it("turns dinars into euros at the client's rate and adds the fee", () => {
    expect(euroPrice(2800, settings)).toEqual({ price: 10, fee: 0.98, total: 10.98 });
  });

  it("always leaves enough to give the salon its full price", () => {
    for (const dinars of [100, 200, 999, 1500, 2500, 12_345, 60_000]) {
      const { price, fee, total } = euroPrice(dinars, settings);
      const received = total * (1 - 0.0325) - 0.25;
      expect(received * 270).toBeGreaterThanOrEqual(dinars - 0.01);
      expect(price + fee).toBeCloseTo(total, 5);
      expect(total).toBeGreaterThanOrEqual(0.5);
    }
  });
});
