import { describe, expect, it } from "vitest";
import { exposed, mergeReports, nearby, observations, operations, readNotices, type Notice } from "./incidents";
import { createRouteEngine } from "./pathfinder";
import { updateInbox } from "../ui/useWatches";
import type { CostsConfig, GeoNode, RouteRequest } from "./types";
import costs from "../data/costs.config.json";
import published from "../../public/operations.json";
import network from "../data/nodes.json";
import bases from "../data/militaryBases.json";
import signals from "../../public/signals.json";
import { readSignals, scorecard } from "./signals";

const hubs: GeoNode[] = ["a", "b", "c"].map((id, i) => ({ id, name: id, country: "France", kind: "city", lat: 45 + i, lon: 2 }));
const nodes = new Map(hubs.map((n) => [n.id, n]));
const now = Date.parse("2026-12-30T12:00:00Z");
const closure: Notice = {
  id: "rail-1", source: "Operator", url: "https://example.org/bulletin", status: "closed", label: "Track shut",
  target: "leg", key: "a|b", mode: "rail", verifiedAt: "2026-12-30T11:00:00Z",
  effectiveAt: "2026-12-30T11:30:00Z", expiresAt: "2026-12-30T15:00:00Z",
};
const reopening: Notice = { ...closure, status: "reopened", label: "Track reopened", verifiedAt: "2026-12-30T11:55:00Z" };

describe("operational intelligence", () => {
  it("validates published warnings and measures lead from first detection, not publication", () => {
    expect(readSignals(signals).observations).toBeGreaterThan(0);
    const cases = ["a", "b", "c"].map((id) => ({ id, firstSeen: closure.verifiedAt, label: "signal" }));
    expect(scorecard(cases, { a: { outcome: "confirmed", confirmedAt: closure.expiresAt }, b: { outcome: "false alarm" } }))
      .toEqual({ confirmed: 1, falseAlarms: 1, pending: 1, meanLead: 4 });
  });
  it("checks every published operational bulletin against the network", () => {
    const all = [...network, ...bases] as GeoNode[];
    expect(readNotices(published, new Map(all.map((n) => [n.id, n])), Date.now())).toEqual(published);
  });

  it("finds a fresh disaster mid-lane across the date line, without closing the lane", () => {
    const pacific = new Map([
      ["a", { ...hubs[0], lat: 0, lon: 170 }], ["b", { ...hubs[1], lat: 0, lon: -170 }],
    ]);
    const [e] = observations({
      hazards: [{ id: "gdacs_tc_test", hazardKind: "cyclone", center: [180, 0], radiusKm: 50, modes: ["sea"],
        detectedAt: closure.verifiedAt, access: "hazard", security: 20, surchargeEurPerKm: 3, tollEur: 0, label: "Storm" }],
      feeds: { sources: [], updatedAt: null }, conditions: [], borders: [], ports: { asOf: null, ports: [] },
    }, pacific, now);
    expect(e.status).toBe("reported");
    const merged = mergeReports([e, { ...e, id: "another-provider", source: "Second source" }]);
    expect(merged).toHaveLength(1);
    expect(merged[0].updates?.map((update) => update.source)).toEqual(["GDACS", "Second source"]);
    const leg = { from: "a", to: "b", mode: "sea" as const };
    expect(exposed(e, leg, pacific)).toBe(true);
    expect(exposed(e, { ...leg, via: [[180, 10]] }, pacific)).toBe(false);
    expect(exposed(e, { ...leg, mode: "air" }, pacific)).toBe(false);
  });

  it("requires dated evidence, a valid scope and a known link", () => {
    for (const change of [{ url: "" }, { verifiedAt: "bad" }, { expiresAt: closure.verifiedAt }, { key: "a|missing" }, { mode: "all" }]) {
      expect(() => readNotices([{ ...closure, ...change }], nodes, now)).toThrow();
    }
  });

  it("deduplicates updates, respects effective dates and never treats expiry as reopening", () => {
    const reports = readNotices([reopening, closure, closure], nodes, now);
    expect(operations(reports, nodes, now - 3600000)).toHaveLength(0);
    const [event] = operations(reports, nodes, now);
    expect(event.status).toBe("reopened");
    expect(event.history).toEqual([reopening, closure]);
    expect(operations([closure], nodes, Date.parse(closure.expiresAt))[0].status).toBe("unverified");
    expect(nearby(event, hubs[0], 100)).toBe(true);
  });

  it("bypasses only the affected mode in both directions and restores the original path", () => {
    const engine = createRouteEngine(hubs, [
      { from: "a", to: "b", mode: "rail" }, { from: "b", to: "c", mode: "rail" },
      { from: "a", to: "c", mode: "rail" }, { from: "a", to: "b", mode: "truck" },
    ], costs as CostsConfig);
    const request: RouteRequest = { originId: "b", destinationId: "a", allowedModes: ["rail"] };
    const [event] = operations([closure], nodes, now);
    expect(exposed(event, engine.computeRoutes(request)[0].legs[0], nodes)).toBe(true);
    expect(engine.computeRoutes({ ...request, avoid: event.rules })[0].legs.map((l) => l.to)).toEqual(["c", "a"]);
    expect(engine.computeRoutes({ ...request, avoid: event.rules, allowedModes: ["truck"] })[0].legs).toHaveLength(1);
    expect(engine.computeRoutes(request)[0].legs).toHaveLength(1);
    expect(engine.computeRoutes({ ...request, avoid: [{ mode: "rail", target: "node", key: "a" }] })).toEqual([]);
  });

  it("alerts a saved lane once per transition, including reopening", () => {
    const watches = [{ watch: { name: "A to B", legs: [{ from: "a", to: "b", mode: "rail" as const }] }, seen: {} }];
    const events = operations([closure], nodes, now);
    const first = updateInbox({ watches, alerts: [] }, events, nodes, now);
    expect(first.alerts).toHaveLength(1);
    expect(updateInbox(first, events, nodes, now)).toBe(first);
    const next = updateInbox(first, operations([closure, reopening], nodes, now), nodes, now);
    expect(next.alerts[0]).toContain("reopened");
  });

  it("flags conflicting authorities without confusing a single source's update with disagreement", () => {
    const alternative = { ...reopening, source: "Other authority" };
    expect(operations([closure, alternative], nodes, now)[0].status).toBe("conflicting");
    expect(operations([closure, alternative, reopening], nodes, now)[0].status).toBe("reopened");
  });
});
