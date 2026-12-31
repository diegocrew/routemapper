import type { Currency } from "./money";

export type Status = "quoted" | "modelled" | "overridden" | "excluded" | "unknown";
export type Unit = "money" | "money/km" | "money/h" | "money/day" | "money/l" | "km" | "h" | "l/100km";

/** A number that knows where it came from. */
export interface Figure {
  /** Null when unknown, never 0: a missing toll and a free road are different things. */
  value: number | null;
  unit: Unit;
  /** Set for every money unit. */
  currency?: Currency;
  status: Status;
  source: string;
  observedAt: string;
}

export const isUnknown = (figure: Figure) => figure.status !== "excluded" && (figure.status === "unknown" || figure.value === null);

/** What the figure counts for: nothing when excluded, null when not known. */
export const amountOf = (figure: Figure) => (figure.status === "excluded" ? 0 : isUnknown(figure) ? null : figure.value);

export const excluded = (unit: Unit, currency?: Currency): Figure => ({
  value: null, unit, currency, status: "excluded", source: "", observedAt: "",
});
