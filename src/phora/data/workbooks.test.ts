import { describe, expect, it } from "vitest";
import { readSheet } from "../../../tools/lib/xlsx.mjs";
import { priceQuote, type QuoteInput, type Trip } from "../cost/engine";
import { excluded, type Figure, type Unit } from "../cost/figure";
import { compareSites, type SiteProject } from "../locate/locate";
import { predictionOf, readBackup, type Backup } from "./model";
import { quoteSheets, siteSheets } from "./workbooks";
import { columnName, workbook } from "./xlsx";
import { EMPTY_LOCATE, statusKey } from "../ui/locateForm";

const fig = (value: number, unit: Unit): Figure => ({
  value, unit, currency: unit.startsWith("money") ? "EUR" : undefined, status: "quoted", source: "test", observedAt: "2026-12-25",
});
const none = excluded("money/day");
const trip = (emptyKm: number, loadedKm: number, hours: number, daysUsed: number, tolls: number): Trip => ({
  emptyKm: fig(emptyKm, "km"), loadedKm: fig(loadedKm, "km"), paidHours: fig(hours, "h"), daysUsed, tolls: fig(tolls, "money"),
  ferry: excluded("money"), parking: excluded("money"), other: excluded("money"),
});
const input: QuoteInput = {
  vehicle: {
    fuelEmpty: fig(24, "l/100km"), fuelLoaded: fig(30, "l/100km"), fuelPrice: fig(1.4, "money/l"), adBlue: fig(0, "money/km"),
    tyres: fig(0.04, "money/km"), maintenance: fig(0.06, "money/km"), driver: fig(22, "money/h"),
    lease: fig(150, "money/day"), depreciation: none, interest: none, insurance: none, overhead: none,
  },
  job: trip(40, 620, 14, 2, 132), alternative: trip(600, 0, 9.5, 1, 120), alternativeIncome: excluded("money"),
  returnIncome: excluded("money"), returnBooked: false, adjustmentsCents: 0, targetMargin: 0.1, currency: "EUR", rates: null,
};
const project: SiteProject = {
  sites: [{ name: "A", annualRent: 900_000, requirements: [] }, { name: "B", annualRent: 720_000, requirements: [] }],
  zones: [{ name: "Z", count: 12_000 }],
  lanes: [{ site: "A", zone: "Z", km: 100, hours: 2, toll: 0 }, { site: "B", zone: "Z", km: 112, hours: 2.25, toll: 0 }],
  perKm: 0.75, perHour: 32, tollsInRate: false, countsAre: "round-trips", dropsPerTour: 1, lanesAre: "round-trip", spread: 0.1, tieShare: 0, maxLaneHours: null,
};

describe("workbooks", () => {
  it("carry the engine's prices and keep the inputs as numbers", () => {
    const rows = readSheet(workbook(quoteSheets(input, priceQuote(input), (key) => key)));
    const row = (name: string) => rows.find((r) => r.A === name)!;
    expect([row("walkAway").B, row("walkAwayDays").B, row("target").B]).toEqual([189.24, 339.24, 1199.83]);
    expect(row("cash")).toMatchObject({ C: 779.84, D: 590.6 });
  });

  it("floors the displayed prices only after applying extra days", () => {
    const prices = (income: number) => {
      const booked = { ...input, returnBooked: true, returnIncome: fig(income, "money") };
      const sheets = quoteSheets(booked, priceQuote(booked), String);
      return readSheet(workbook(sheets)).filter((r) => ["walkAway", "walkAwayDays", "target"].includes(String(r.A))).map((r) => r.B);
    };
    expect(prices(300)).toEqual([0, 39.24, 899.83]);
    expect(prices(1500)).toEqual([0, 0, 0]);
  });

  it("refuse an incomplete quote or comparison", () => {
    const unknown = { ...input, job: { ...input.job, tolls: { ...fig(0, "money"), value: null, status: "unknown" as const } } };
    expect(() => quoteSheets(unknown, priceQuote(unknown), String)).toThrow(/incomplete/);
    const gap = { ...project, lanes: project.lanes.slice(1) };
    expect(() => siteSheets(gap, compareSites(gap), "EUR", String)).toThrow(/incomplete/);
  });

  it("write the site totals and escape names", () => {
    const odd = { ...project, sites: [{ ...project.sites[0], name: '=A&<"' }, project.sites[1]], lanes: [{ ...project.lanes[0], site: '=A&<"' }, project.lanes[1]] };
    const rows = readSheet(workbook(siteSheets(odd, compareSites(odd), "EUR", (key) => key)));
    expect(rows[1]).toMatchObject({ A: '=A&<"', D: 2_568_000, G: 0 });
    expect(rows[2]).toMatchObject({ D: 2_592_000, G: 24_000 });
    expect([0, 25, 26, 701, 702].map(columnName)).toEqual(["A", "Z", "AA", "ZZ", "AAA"]);
  });
});

describe("backups", () => {
  const plan = predictionOf(input, 1, 120_000)!;
  const backup: Backup = {
    app: "phora", version: 1, decisions: [], projects: [],
    vehicles: [{ id: "v", name: "Truck", currency: "EUR", rules: "eu-561", fuelCountry: null, costs: input.vehicle }],
    quotes: [{ id: "q", createdAt: "2026-12-25", engineVersion: "1", from: "A", to: "B", customer: "", vehicleId: "v", vehicleName: "Truck", input, waitingHours: 1, walkAwayCents: 1, targetCents: 2, plan, actual: null }],
  };

  it("freeze the figures a trip is held against", () => {
    expect(plan).toEqual({ km: 660, hours: 14, waitingHours: 1, tollsCents: 13200, fuelCents: 27384, wearCentsPerKm: 10, driverCentsPerHour: 2200, priceCents: 120_000 });
  });

  it("come back as they were, and are refused when damaged", () => {
    expect(readBackup(JSON.stringify(backup))).toEqual(backup);
    const damaged = (change: object) => () => readBackup(JSON.stringify({ ...backup, ...change }));
    expect(() => readBackup("{}")).toThrow(/not a PHORA/);
    expect(damaged({ quotes: [{ id: 1 }] })).toThrow(/quotes/);
    expect(damaged({ vehicles: [{ ...backup.vehicles[0], costs: { ...input.vehicle, interest: fig(1, "money/day") } }] })).toThrow(/lease/);
    expect(damaged({ quotes: [{ ...backup.quotes[0], plan: { ...plan, km: "far" } }] })).toThrow(/km/);
    expect(damaged({ quotes: [...backup.quotes, ...backup.quotes] })).toThrow(/quotes/);
    expect(damaged({ quotes: [{ ...backup.quotes[0], actual: {} }] })).toThrow(/trip/);
    expect(damaged({ decisions: [{ id: "d", value: 0, trips: 5 }] })).toThrow(/correction/);
    expect(damaged({ projects: [{ ...EMPTY_LOCATE, lanes: null }] })).toThrow(/comparison/);
    expect(damaged({ projects: [{ ...EMPTY_LOCATE, lanes: [{ ...project.lanes[0], hours: "two" }] }] })).toThrow(/comparison/);
  });

  it("preserves failed default requirements from older languages and leaves custom labels alone", () => {
    const statuses = { [statusKey("A", "Loading gates")]: "pass", [statusKey("A", "Nakladacie brány")]: "fail" };
    const restore = (requirements: string | null) =>
      readBackup(JSON.stringify({ ...backup, projects: [{ ...EMPTY_LOCATE, requirements, statuses }] })).projects[0];
    expect(restore(null).statuses).toEqual({ [statusKey("A", "Loading gates")]: "fail" });
    expect(restore("Nakladacie brány").statuses).toEqual(statuses);
  });
});
