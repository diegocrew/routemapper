import type { Figure, Unit } from "../cost/figure";
import type { Currency } from "../cost/money";
import { parseDecimal } from "../locate/csv";

export const isBad = (text: string) => text.trim() !== "" && !((parseDecimal(text) ?? -1) >= 0);
/** Null for an empty or unreadable field. */
export const numberIn = (text: string) => (isBad(text) ? null : parseDecimal(text));

export function typed(text: string, unit: Unit, currency?: Currency): Figure {
  const value = numberIn(text);
  return {
    value, unit, currency: unit.startsWith("money") ? currency : undefined,
    status: value === null ? "unknown" : "quoted", source: "user", observedAt: new Date().toISOString().slice(0, 10),
  };
}
