import { describe, expect, it, vi } from "vitest";
import costsData from "../data/costs.config.json";
import { corridorStatus, corridorsAt, disruptionScore, landCorridorsAt, warRiskTier } from "./corridors";
import { applyMarketRates, marketFactors, type MarketSeries } from "./marketRates";
import { createRouteEngine } from "./pathfinder";
import type { BaseEdge, CostsConfig, GeoNode } from "./types";

vi.mock("../data/portActivity.json", () => ({
  default: {
    asOf: new Date(Date.now() - 8 * 86_400_000).toISOString().slice(0, 10),
    ports: [{ nodeId: "slow-port", portName: "Slow", recent: 4, baseline: 17, dwellFactor: 2, label: "Slow port: 4 calls/day" }],
  },
}));

const costs = costsData as CostsConfig;
const NOW = Date.parse("2026-12-19");
const priced = (id: string, value: number, observedAt = "2026-12-18"): MarketSeries => ({
  id, label: id, unit: "points", source: "test", value, observedAt,
});
const ccfi = costs.market.reference.ccfi as number;
const jet = costs.market.reference.jet as number;

describe("market rates", () => {
  it("moves the per-km rate by the series' change times its share, and nothing else", () => {
    const factors = marketFactors(costs.market, [priced("ccfi", ccfi * 1.5), priced("jet", jet * 2)], NOW);
    expect(factors.sea?.factor).toBeCloseTo(1.5);
    expect(factors.air?.factor).toBeCloseTo(1 + costs.market.modes.air!.share);
    expect(factors.truck).toBeUndefined();
    const moved = applyMarketRates(costs, factors);
    expect(moved.modes.sea.eurPerKm).toBeCloseTo(costs.modes.sea.eurPerKm * 1.5);
    expect(moved.modes.sea.hubEur).toBe(costs.modes.sea.hubEur);
    expect(moved.modes.truck).toEqual(costs.modes.truck);
  });

  it("makes dollar-priced freight dearer in euros when the dollar strengthens", () => {
    const eurusd = costs.market.reference.eurusd as number;
    const factors = marketFactors(costs.market, [priced("ccfi", ccfi), priced("jet", jet), priced("eurusd", eurusd / 1.1)], NOW);
    expect(factors.sea?.factor).toBeCloseTo(1.1);
    expect(factors.air?.factor).toBeCloseTo(1); // fuel is already stored in euros
  });

  it("caps a spike and ignores a price too old to be current", () => {
    expect(marketFactors(costs.market, [priced("ccfi", ccfi * 9)], NOW).sea?.factor).toBe(costs.market.maxFactor);
    expect(marketFactors(costs.market, [priced("ccfi", ccfi * 2, "2026-10-01")], NOW).sea).toBeUndefined();
  });
});

describe("disrupted ports", () => {
  const port = (id: string, lon: number): GeoNode => ({ id, name: id, country: "X", kind: "seaport", lat: 0, lon });
  const nodes = [port("a", 0), port("slow-port", 5), port("b", 10)];
  const edges: BaseEdge[] = [
    { from: "a", to: "slow-port", mode: "sea" },
    { from: "slow-port", to: "b", mode: "sea" },
  ];
  const route = (originId: string, destinationId: string) =>
    createRouteEngine(nodes, edges, costs).computeRoutes({ originId, destinationId, allowedModes: ["sea"] })[0];

  it("adds the wait whether the port is loading or unloading", () => {
    const arriving = route("a", "slow-port");
    const leaving = route("slow-port", "a");
    expect(arriving.conditions).toEqual(["Slow port: 4 calls/day"]);
    expect(leaving.conditions).toEqual(["Slow port: 4 calls/day"]);
    expect(arriving.totalHours).toBeCloseTo(leaving.totalHours);
  });

  it("does not hold up a ship that only sails past", () => {
    const through = route("a", "b");
    expect(through.legs).toHaveLength(2);
    expect(through.conditions).toEqual([]);
    const perHour = costs.modes.sea.kmPerHour;
    const sailing = through.legs.reduce((sum, leg) => sum + leg.distanceKm / perHour, 0);
    const slowOne = route("a", "slow-port");
    // Past the slow port: one ordinary loading. Into it: that plus the wait.
    expect(through.totalHours - sailing).toBeLessThan(slowOne.totalHours - slowOne.legs[0].distanceKm / perHour);
  });
});

describe("corridor status", () => {
  it("rises with lost traffic, threat and incidents, within 0-100", () => {
    expect(disruptionScore(100, 100, 100, 0)).toBe(0);
    expect(disruptionScore(0, 100, 100, 0)).toBe(100);
    expect(disruptionScore(200, 100, 100, 0)).toBe(0); // busier than usual is not disruption
    expect(disruptionScore(50, 100, 30, 0)).toBeGreaterThan(disruptionScore(50, 100, 90, 0));
    expect(disruptionScore(50, 100, 30, 3)).toBeGreaterThan(disruptionScore(50, 100, 30, 0));
    // Danger alone never reads as a closure.
    expect(corridorStatus(disruptionScore(100, 100, 0, 50))).not.toBe("disrupted");
  });

  it("tiers war risk from the zone's security and sorts the worst first", () => {
    expect([12, 30, 55, 90].map(warRiskTier)).toEqual(["critical", "high", "elevated", "low"]);
    const base = { name: "x", asOf: "2026-12-13", baseline: 100, daily: [1, 2] };
    const list = corridorsAt([{ ...base, zoneId: "dover_strait", recent: 100 }, { ...base, zoneId: "hormuz", recent: 1 }], NOW);
    expect(list.map((c) => c.zoneId)).toEqual(["hormuz", "dover_strait"]);
    expect(list[0].status).toBe("disrupted");
  });

  it("lists land crossings, with a closed border at the top", () => {
    const list = landCorridorsAt(NOW);
    expect(list[0]).toMatchObject({ zoneId: "wagah", closed: true, disruption: 100, status: "disrupted" });
    expect(list.map((c) => c.zoneId)).toEqual(expect.arrayContaining(["channel_tunnel", "khorgos_gateway", "middle_corridor_caucasus"]));
    expect(list.slice(1).every((c) => c.disruption < 100)).toBe(true);
  });
});
