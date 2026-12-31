import { describe, expect, it } from "vitest";
import { createRouteEngine } from "./pathfinder";
import { borderCheck, eligibilityChecks } from "./restrictions";
import type { BaseEdge, CostsConfig, GeoNode, Mode } from "./types";
import nodesData from "../data/nodes.json";
import edgesData from "../data/edges.json";
import costsData from "../data/costs.config.json";

const nodes = nodesData as GeoNode[];
const costs = costsData as CostsConfig;
const engine = createRouteEngine(nodes, edgesData as BaseEdge[], costs);
const id = (name: string) => {
  const node = nodes.find((n) => n.name === name && n.kind !== "military");
  if (!node) throw new Error(`no node called ${name}`);
  return node.id;
};
const shanghaiWarsaw = (departureDate: string, allowedModes: Mode[], includeOptIn = false) =>
  engine.computeRoutes({
    originId: id("Shanghai"),
    destinationId: id("Warsaw"),
    allowedModes,
    departureDate,
    month: Number(departureDate.slice(5, 7)),
    weightTonnes: 20,
    includeOptIn,
  });
const crossesArctic = (options: ReturnType<typeof shanghaiWarsaw>) =>
  options.some((o) => o.legs.some((leg) => leg.zones && "northern_sea_route" in leg.zones));

describe("the Arctic route", () => {
  it("is left out in August unless asked for", () => {
    const usual = shanghaiWarsaw("2027-08-01", ["sea", "truck"]);
    expect(usual.length).toBeGreaterThan(0);
    expect(crossesArctic(usual)).toBe(false);
    expect(crossesArctic(shanghaiWarsaw("2027-08-01", ["sea", "truck"], true))).toBe(true);
  });

  it("stays shut in December even when asked for", () => {
    const options = shanghaiWarsaw("2026-12-24", ["sea", "truck"], true);
    expect(options.length).toBeGreaterThan(0);
    expect(crossesArctic(options)).toBe(false);
  });
});

describe("rail through Russia and Belarus", () => {
  it("stays bookable but says what to check", () => {
    const options = shanghaiWarsaw("2027-08-01", ["rail", "truck"]);
    expect(options.length).toBeGreaterThan(0);
    for (const option of options) expect(option.checks.join(" ")).toMatch(/Russia or Belarus/);
  });

  it("does not close the border or flag other modes", () => {
    const closed = borderCheck({ allowMilitaryNodes: false } as Parameters<typeof borderCheck>[0]);
    expect(closed("Belarus", "Poland", "rail")).toBeFalsy();
    expect(eligibilityChecks("Belarus", "Poland", "rail")).toHaveLength(1);
    expect(eligibilityChecks("Germany", "Poland", "rail")).toEqual([]);
    expect(eligibilityChecks("Belarus", "Poland", "truck")).toEqual([]);
  });
});

describe("price parts", () => {
  it("add up to the price of every leg and route", () => {
    const options = shanghaiWarsaw("2027-08-01", ["sea", "air", "rail", "truck"]);
    expect(options.length).toBeGreaterThan(0);
    for (const option of options) {
      const sums = option.legs.map(({ parts }) => parts.freight + parts.handling + parts.tolls + parts.surcharges);
      option.legs.forEach((leg, i) => expect(sums[i]).toBeCloseTo(leg.eur, 6));
      expect(sums.reduce((a, b) => a + b, 0)).toBeCloseTo(option.totalEur, 6);
    }
  });

  it("scale with the consignment", () => {
    const heavy = engine.computeRoutes({
      originId: id("Shanghai"), destinationId: id("Warsaw"), allowedModes: ["sea", "truck"], month: 8, departureDate: "2027-08-01", weightTonnes: 60,
    })[0];
    const light = shanghaiWarsaw("2027-08-01", ["sea", "truck"])[0];
    expect(heavy.units).toBeCloseTo(3 * light.units, 6);
    expect(heavy.legs[0].parts.freight).toBeCloseTo(3 * light.legs[0].parts.freight, 6);
  });
});
