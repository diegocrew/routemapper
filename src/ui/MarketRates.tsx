import type { MarketFactor } from "../engine/marketRates";
import type { Mode } from "../engine/types";
import { MODE_LABELS } from "../map/modeStyle";
import { useFormat } from "./settings";

interface MarketRatesProps {
  factors: Partial<Record<Mode, MarketFactor>>;
  /** What the prices are compared against, e.g. "2019 average". */
  referenceLabel: string;
}

const signed = (ratio: number) => `${ratio >= 0 ? "+" : "−"}${Math.abs(Math.round(ratio * 100))}%`;

export function MarketRates({ factors, referenceLabel }: MarketRatesProps) {
  const format = useFormat();
  const rows = Object.entries(factors) as [Mode, MarketFactor][];
  return (
    <details className="info-section">
      <summary>Market rates: {rows.length === 0 ? "no current prices, using flat rates" : `vs ${referenceLabel}`}</summary>
      <ul className="market-list">
        {rows.map(([mode, { series, factor, change }]) => (
          <li key={mode}>
            <strong>
              {MODE_LABELS[mode]} {signed(format.againstReference(factor) - 1)} {format.perDistance}
            </strong>
            <span>
              {series.label}: {series.unit === "€/L" ? format.fuel(series.value) : `${series.value.toLocaleString("en-US")} ${series.unit}`} (
              {signed(format.againstReference(1 + change) - 1)} in {format.currencyName}), {series.observedAt}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}
