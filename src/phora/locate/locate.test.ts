import { describe, expect, it } from "vitest";
import { LANE_TEMPLATE, parseCsv, parseDecimal, readLanes } from "./csv";
import { compareSites, type SiteProject } from "./locate";

/** Appendix B of expansion.md. */
const project: SiteProject = {
  sites: [
    { name: "A", annualRent: 900_000, requirements: [] },
    { name: "B", annualRent: 720_000, requirements: [] },
  ],
  zones: [{ name: "Region 1", count: 12_000 }],
  lanes: [
    { site: "A", zone: "Region 1", km: 100, hours: 2, toll: 0 },
    { site: "B", zone: "Region 1", km: 112, hours: 2.25, toll: 0 },
  ],
  perKm: 0.75, perHour: 32, tollsInRate: false, countsAre: "round-trips", dropsPerTour: 1, lanesAre: "round-trip",
  spread: 0, tieShare: 0, maxLaneHours: null,
};
const withToll = (toll: number | null): SiteProject => ({ ...project, lanes: project.lanes.map((lane) => ({ ...lane, toll })) });

describe("comparing sites", () => {
  it("reproduces the worked warehouse example", () => {
    const { results, outcome, trips } = compareSites(project);
    expect(results.map((r) => r.transport / trips)).toEqual([139, 156]);
    expect(outcome).toMatchObject({ kind: "lead", leader: "A", runnerUp: "B", difference: 24_000 });
    if (outcome.kind !== "lead") return;
    expect(outcome.breakEven.runnerUpRent).toBe(696_000);
    expect(outcome.breakEven.trips).toBeCloseTo(10_588.24, 1);
    expect(outcome.breakEven.minutes).toBeCloseTo(11.25);
  });

  it("calls a lead of under one percent a tie by default", () => {
    expect(compareSites({ ...project, spread: 0.1, tieShare: 0.03 }).outcome.kind).toBe("tie");
    expect(compareSites({ ...project, spread: 0.2 }).outcome.kind).toBe("tie");
  });

  it("declares no winner while a lane, toll or rent is missing", () => {
    expect(compareSites({ ...project, lanes: project.lanes.slice(0, 1) }).outcome).toMatchObject({
      kind: "incomplete", missing: [{ site: "B", zone: "Region 1", what: ["lane"] }], demandShare: 1,
    });
    expect(compareSites(withToll(null)).outcome.kind).toBe("incomplete");
    expect(compareSites({ ...project, sites: [project.sites[0], { ...project.sites[1], annualRent: null }] }).outcome).toMatchObject({
      kind: "incomplete", missingRent: ["B"],
    });
  });

  it("does not add tolls the carrier rate already covers", () => {
    expect(compareSites(withToll(20)).results[0].transport).toBe(12_000 * 159);
    expect(compareSites({ ...withToll(20), tollsInRate: true }).results[0].transport).toBe(12_000 * 139);
    expect(compareSites({ ...withToll(null), tollsInRate: true }).outcome.kind).toBe("lead");
  });

  it("lists an unverified gate, and never lets a failing site win", () => {
    const gate = (status: "unverified" | "fail"): SiteProject => ({
      ...project,
      sites: [{ ...project.sites[0], requirements: [{ name: "Loading gate", status }] }, project.sites[1], { ...project.sites[1], name: "C", annualRent: 750_000 }],
      lanes: [...project.lanes, { ...project.lanes[1], site: "C" }],
    });
    expect(compareSites(gate("unverified"))).toMatchObject({ unverified: [{ site: "A", names: ["Loading gate"] }], outcome: { leader: "A" } });
    expect(compareSites(gate("fail"))).toMatchObject({ failed: [{ site: "A" }], outcome: { leader: "B", runnerUp: "C" } });
  });

  it("turns drops into tours and one-way lanes into round trips", () => {
    const { trips, results } = compareSites({ ...project, countsAre: "drops", dropsPerTour: 10, lanesAre: "one-way" });
    expect(trips).toBe(1200);
    expect(results.find((r) => r.name === "A")!.transport).toBe(1200 * 278);
  });

  it("measures demand served on time", () => {
    const { results } = compareSites({ ...project, maxLaneHours: 1 });
    expect(results.map((r) => [r.name, r.onTime])).toEqual([["A", 1], ["B", 0]]);
  });

  it("rejects duplicate lanes", () => {
    expect(compareSites({ ...project, lanes: [...project.lanes, project.lanes[0]] }).outcome.kind).toBe("invalid");
  });
});

describe("importing lanes", () => {
  it("reads the template, decimal commas and blanks", () => {
    expect(readLanes(LANE_TEMPLATE).lanes).toEqual(project.lanes);
    expect(readLanes("site,zone,km,hours,toll\nA,Z,100.5,2,\n").lanes[0]).toMatchObject({ km: 100.5, toll: null });
    expect(parseCsv('a;"x;""y"""\r\n\r\nb;2')).toEqual([["a", 'x;"y"'], ["b", "2"]]);
    expect(["1 234,5", "1.234,5", "1,234.5", "12a", "", "-3"].map(parseDecimal)).toEqual([1234.5, 1234.5, 1234.5, null, null, -3]);
  });

  it("rejects duplicates, other units, bad numbers and missing columns", () => {
    const codes = (text: string) => readLanes(text).problems.map((p) => p.code);
    expect(codes("site;zone;km;hours;toll\nA;Z;1;1;0\nA;Z;2;1;0")).toEqual(["duplicate"]);
    expect(codes("site;zone;miles;hours;toll\nA;Z;1;1;0")).toEqual(["units"]);
    expect(codes("site;zone;km;hours;toll;unit\nA;Z;1;1;0;km\nB;Z;1;1;0;mi")).toEqual(["units"]);
    expect(codes("site;zone;km;hours;toll\nA;Z;far;1;-2")).toEqual(["number", "number"]);
    expect(codes("site;zone;km\nA;Z;1")).toEqual(["columns"]);
  });
});
