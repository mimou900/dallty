export type EuroSettings = {
  euro_client_rate: number;
  euro_salon_rate: number;
  card_fee_percent: number;
  card_fee_fixed: number;
};

export type EuroPrice = { price: number; fee: number; total: number };

/** Cards are refused below half a euro. */
const LEAST = 0.5;

const up = (n: number) => Math.ceil(Math.round(n * 1e6) / 1e4) / 100;

/**
 * A price in dinars, for a card that pays in euros. The salon is owed its own price in dinars,
 * so the fee covers everything around it: what those dinars cost, and the card itself.
 */
export function euroPrice(dinars: number, s: EuroSettings): EuroPrice {
  const price = up(dinars / s.euro_client_rate);
  const cost = Math.max(price, dinars / s.euro_salon_rate);
  const total = Math.max(
    LEAST,
    up((cost + Number(s.card_fee_fixed)) / (1 - s.card_fee_percent / 100)),
  );
  return { price, fee: Math.round((total - price) * 100) / 100, total };
}
