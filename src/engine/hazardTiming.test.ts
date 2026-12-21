import { describe, expect, it, vi } from "vitest";
import { createRouteEngine } from "./pathfinder";
import type { BaseEdge, CostsConfig, GeoNode } from "./types";
import costsData from "../data/costs.config.json";

vi.mock("../data/hazardZones.json", () => {
  const zone = (id: string, label: string, window: object) => ({
    id, label, access: "hazard", hazardKind: "cyclone",
    center: [100, 50], radiusKm: 10, security: 10, surchargeEurPerKm: 5, tollEur: 0, ...window,
  });
  return {
    default: [
      zone("test-storm", "Test storm", { activeFrom: "2026-09-10T00:00:00Z", activeUntil: "2026-09-12T00:00:00Z" }),
      zone("day-one", "Forecast to end on day one", { activeUntil: "2026-09-11T00:00:00Z", endsByForecast: true }),
      zone("day-one-data", "Observed, data good for a day", { activeUntil: "2026-09-11T00:00:00Z" }),
      zone("day-20", "Forecast from day 20", { activeFrom: "2026-09-30T00:00:00Z", activeUntil: "2026-10-01T00:00:00Z", endsByForecast: true }),
      zone("twin-now", "Twin", { activeUntil: "2026-10-01T00:00:00Z" }),
      zone("twin-over", "Twin", { activeUntil: "2026-09-10T01:00:00Z", endsByForecast: true }),
    ],
  };
});

const nodes: GeoNode[] = [
  { id: "test-start", name: "Start", country: "X", kind: "seaport", lat: 0, lon: 0 },
  { id: "test-end", name: "End", country: "X", kind: "seaport", lat: 1, lon: 1 },
];
const edge: BaseEdge = { from: "test-start", to: "test-end", mode: "sea" };
const costs = costsData as CostsConfig;

describe("hazard timing in route results", () => {
  it.each(["2026-10-01", "2026-01-01"])("ignores hazards outside the planning window for %s", (departureDate) => {
    const plain = createRouteEngine(nodes, [edge], costs);
    const tagged = createRouteEngine(nodes, [{ ...edge, zones: { "test-storm": 10 } }], costs);
    for (const [originId, destinationId] of [[edge.from, edge.to], [edge.to, edge.from]]) {
      const request = { originId, destinationId, allowedModes: ["sea" as const], departureDate, preferSafety: true };
      const expected = plain.computeRoutes(request);
      const actual = tagged.computeRoutes(request);
      expect(actual.map(({ totalEur, securityScore }) => ({ totalEur, securityScore })))
        .toEqual(expected.map(({ totalEur, securityScore }) => ({ totalEur, securityScore })));
      expect(actual[0].zoneLabels).toEqual([]);
      expect(actual[0].hazardWarnings).toEqual([]);
      expect(actual[0].clearedHazards).toEqual([]);
    }
  });

  it("keeps active hazards in prices, scores and warnings", () => {
    const request = { originId: edge.from, destinationId: edge.to, allowedModes: ["sea" as const], departureDate: "2026-09-10" };
    const [plain] = createRouteEngine(nodes, [edge], costs).computeRoutes(request);
    const [tagged] = createRouteEngine(nodes, [{ ...edge, zones: { "test-storm": 10 } }], costs).computeRoutes(request);
    expect(tagged.totalEur).toBeGreaterThan(plain.totalEur);
    expect(tagged.securityScore).toBeLessThan(plain.securityScore);
    expect(tagged.hazardWarnings).toHaveLength(1);
  });

  describe("what the route card says", () => {
    // Leg one takes about eleven days, leg two under one, so day one is during the first and long before the second.
    const stops: GeoNode[] = [0, 60, 65].map((lon, i) => ({ id: `stop-${i}`, name: `Stop ${i}`, country: "X", kind: "seaport", lat: 0, lon }));
    const route = (legOne?: Record<string, number>, legTwo?: Record<string, number>) => {
      const edges: BaseEdge[] = [
        { from: "stop-0", to: "stop-1", mode: "sea", zones: legOne }, { from: "stop-1", to: "stop-2", mode: "sea", zones: legTwo },
      ];
      const [option] = createRouteEngine(stops, edges, costs).computeRoutes({
        originId: "stop-0", destinationId: "stop-2", allowedModes: ["sea"], departureDate: "2026-09-10",
      });
      return option;
    };
    const said = ({ hazardWarnings, clearedHazards, upcomingHazards, uncertainHazards }: ReturnType<typeof route>) =>
      ({ warned: hazardWarnings.length, clearedHazards, upcomingHazards, uncertainHazards });
    const quiet = { warned: 0, clearedHazards: [], upcomingHazards: [], uncertainHazards: [] };

    it("warns when a short hazard falls inside a long leg that ends after it", () => {
      expect(said(route({ "day-one": 100 }))).toEqual({ ...quiet, warned: 1 });
      expect(said(route({ "day-one-data": 100 }))).toEqual({ ...quiet, warned: 1 });
    });

    it("says a forecast ends before arrival only when it is a forecast", () => {
      expect(said(route(undefined, { "day-one": 100 }))).toEqual({ ...quiet, clearedHazards: ["Forecast to end on day one"] });
      expect(said(route(undefined, { "day-one-data": 100 }))).toEqual({ ...quiet, uncertainHazards: ["Observed, data good for a day"] });
    });

    it("does not call a hazard that has not begun cleared", () => {
      expect(said(route({ "day-20": 100 }))).toEqual({ ...quiet, upcomingHazards: ["Forecast from day 20"] });
    });

    it("reports a hazard met on several legs, or under one name twice, once and at its most serious", () => {
      expect(said(route({ "day-one": 100 }, { "day-one": 100 }))).toEqual({ ...quiet, warned: 1 });
      expect(said(route(undefined, { "twin-over": 100, "twin-now": 100 }))).toEqual({ ...quiet, warned: 1 });
    });

    it("prices all of them alike, whatever the message", () => {
      const totals = ["day-one", "day-one-data", "day-20"].map((id) => route(undefined, { [id]: 100 }).totalEur);
      expect(new Set(totals).size).toBe(1);
      expect(totals[0]).toBeGreaterThan(route().totalEur);
    });
  });
});