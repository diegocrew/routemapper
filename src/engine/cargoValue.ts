/**
 * Cargo value at which paying more to arrive sooner breaks even: the capital
 * tied up in the goods costs `annualRate` a year for every day they travel.
 * Null when the dearer route is not the quicker one.
 */
export function breakEvenCargoValue(extraCost: number, daysSaved: number, annualRate: number): number | null {
  if (!(extraCost > 0 && daysSaved > 0 && annualRate > 0)) return null;
  return (extraCost * 365) / (annualRate * daysSaved);
}
