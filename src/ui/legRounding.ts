/**
 * Whole dollars per leg that add up exactly to the rounded route total, so the
 * per-leg breakdown never disagrees with the card's headline by a dollar of
 * rounding. Largest-remainder: floor everything, then hand the missing dollars
 * to the legs that lost the most to the floor.
 */
export function roundedLegUsd(legUsd: number[]): number[] {
  const target = Math.round(legUsd.reduce((sum, usd) => sum + usd, 0));
  const floored = legUsd.map(Math.floor);
  let missing = target - floored.reduce((sum, usd) => sum + usd, 0);
  const order = legUsd.map((usd, i) => ({ i, rest: usd - Math.floor(usd) })).sort((a, b) => b.rest - a.rest);
  for (const { i } of order) {
    if (missing <= 0) break;
    floored[i] += 1;
    missing -= 1;
  }
  return floored;
}
