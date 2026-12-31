export type Currency = "EUR" | "CZK" | "PLN";
export const CURRENCIES: Currency[] = ["EUR", "CZK", "PLN"];

/** Exchange rates as published for one day. A quote keeps the set it was priced with. */
export interface Rates {
  /** Units of the currency for one euro. */
  perEur: Partial<Record<Currency, number>>;
  observedAt: string;
  source: string;
}

/** Whole cents, haléře or grosze. */
export const toCents = (amount: number) => Math.round(amount * 100 + Math.sign(amount) * 1e-7);

/** Null when there is no rate: guessing one, or adding the amounts as they stand, would misprice the job. */
export function convert(amount: number, from: Currency, to: Currency, rates: Rates | null): number | null {
  if (from === to) return amount;
  const rate = (currency: Currency) => (currency === "EUR" ? 1 : rates?.perEur[currency]);
  const [a, b] = [rate(from), rate(to)];
  return a && b ? (amount / a) * b : null;
}
