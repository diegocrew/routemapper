import marketRatesData from "../data/marketRates.json";
import type { CostsConfig, Mode } from "./types";

export interface MarketSeries {
  id: string;
  label: string;
  unit: string;
  source: string;
  value: number;
  observedAt: string;
}

export interface MarketFactor {
  series: MarketSeries;
  /** Multiplies the mode's per-km rate. */
  factor: number;
  /** The price in euros against its reference level: 0.5 is 50% above. */
  change: number;
}

export const marketSeries = marketRatesData as MarketSeries[];

/**
 * How far this week's prices move each mode's per-km rate.
 *
 * The flat rates in costs.config.json describe one fixed market. A mode's
 * `share` is how much of its rate follows the series it is tied to: all of it
 * for sea, where CCFI *is* the freight rate, but only the fuel part of a truck's
 * or an aircraft's. A price too old to describe the present moves nothing, so a
 * dead feed falls back to the plain rates rather than freezing a spike.
 */
export function marketFactors(
  market: CostsConfig["market"],
  series: MarketSeries[],
  now: number,
): Partial<Record<Mode, MarketFactor>> {
  const factors: Partial<Record<Mode, MarketFactor>> = {};
  const against = (id: string) => {
    const latest = series.find((s) => s.id === id);
    const reference = market.reference[id];
    if (!latest || typeof reference !== "number") return undefined;
    if (!(now - Date.parse(latest.observedAt) <= market.maxAgeDays * 86_400_000)) return undefined;
    return { latest, ratio: latest.value / reference };
  };
  // Fewer dollars to the euro than in the reference year makes dollar-priced freight dearer. With no current rate, assume it has not moved.
  const dollar = 1 / (against("eurusd")?.ratio ?? 1);

  for (const [mode, rule] of Object.entries(market.modes) as [Mode, NonNullable<CostsConfig["market"]["modes"][Mode]>][]) {
    const price = against(rule.series);
    if (!price) continue;
    const { latest } = price;
    const change = price.ratio * (rule.pricedInUsd ? dollar : 1) - 1;
    const factor = Math.min(market.maxFactor, Math.max(market.minFactor, 1 + rule.share * change));
    factors[mode] = { series: latest, factor, change };
  }
  return factors;
}

/** Costs with each mode's per-km rate moved to this week's market. Handling fees and tolls are not freight rates and stay put. */
export function applyMarketRates(costs: CostsConfig, factors: Partial<Record<Mode, MarketFactor>>): CostsConfig {
  const modes = { ...costs.modes };
  for (const [mode, { factor }] of Object.entries(factors) as [Mode, MarketFactor][]) {
    modes[mode] = { ...modes[mode], eurPerKm: modes[mode].eurPerKm * factor };
  }
  return { ...costs, modes };
}
