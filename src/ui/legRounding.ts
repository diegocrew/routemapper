/**
 * Whole euros or dollars per leg that add up exactly to the rounded route total, so the
 * per-leg breakdown never disagrees with the card's headline by a unit of
 * rounding. Largest-remainder: floor everything, then hand the missing units
 * to the legs that lost the most to the floor.
 */
export function roundedLegPrices(prices: number[]): number[] {
  const target = Math.round(prices.reduce((sum, price) => sum + price, 0));
  const floored = prices.map(Math.floor);
  let missing = target - floored.reduce((sum, price) => sum + price, 0);
  const order = prices.map((price, i) => ({ i, rest: price - Math.floor(price) })).sort((a, b) => b.rest - a.rest);
  for (const { i } of order) {
    if (missing <= 0) break;
    floored[i] += 1;
    missing -= 1;
  }
  return floored;
}
