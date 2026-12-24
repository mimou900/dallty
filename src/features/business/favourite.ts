/** Said only when enough clients did: five good reviews, not one from a friend. */
export function isFavourite(salon: { rating: number; reviews: number }) {
  return salon.reviews >= 5 && salon.rating >= 4.7;
}
