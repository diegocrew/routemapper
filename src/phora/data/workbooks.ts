/** The one-trip and site-comparison workbooks. Their formulas repeat the engine's, and the tests hold the two together. */
import { amountOf, type Figure } from "../cost/figure";
import type { QuoteInput, QuoteResult, Trip } from "../cost/engine";
import { convert, toCents } from "../cost/money";
import type { Comparison, SiteProject } from "../locate/locate";
import { type Cell, type Sheet } from "./xlsx";

type Label = (key: string) => string;

/** Only for a complete quote: a blank cell would count as 0 in a formula. */
export function quoteSheets(input: QuoteInput, result: QuoteResult, label: Label): Sheet[] {
  if (result.missing.length > 0) throw new Error("incomplete quote");
  const money = (figure: Figure) => {
    const value = amountOf(figure)!;
    return value === 0 ? 0 : convert(value, figure.currency!, input.currency, input.rates)!;
  };
  const rows: Cell[][] = [["PHORA", input.currency, label("job"), label("alternative")], []];
  const at: Record<string, number> = {};
  const add = (key: string, ...cells: Cell[]) => {
    rows.push([label(key), ...cells]);
    at[key] = rows.length;
  };
  const { vehicle } = input;
  for (const key of ["fuelEmpty", "fuelLoaded"] as const) add(key, amountOf(vehicle[key]) ?? 0);
  for (const key of ["fuelPrice", "adBlue", "tyres", "maintenance", "driver", "lease", "depreciation", "interest", "insurance", "overhead"] as const) {
    add(key === "driver" ? "driverRate" : key === "fuelPrice" ? key : `${key}Rate`, amountOf(vehicle[key]) === null ? 0 : money(vehicle[key]));
  }
  rows.push([]);
  const both = (key: string, value: (trip: Trip) => number) => add(key, null, value(input.job), value(input.alternative));
  both("emptyKm", (trip) => amountOf(trip.emptyKm)!);
  both("loadedKm", (trip) => amountOf(trip.loadedKm)!);
  both("paidHours", (trip) => amountOf(trip.paidHours)!);
  both("daysUsed", (trip) => trip.daysUsed);
  rows.push([]);
  const centsOf = (key: string) => [result.job, result.alternative].map((cost) => cost.lines.find((l) => l.key === key)!.cents! / 100);
  const formula = (key: string, text: (column: string) => string, values: number[]) =>
    add(key, null, ...["C", "D"].map((column, i): Cell => ({ formula: text(column), value: values[i] })));
  formula("fuel", (c) => `ROUND((${c}${at.emptyKm}*B${at.fuelEmpty}+${c}${at.loadedKm}*B${at.fuelLoaded})/100*B${at.fuelPrice},2)`, centsOf("fuel"));
  for (const key of ["adBlue", "tyres", "maintenance"]) {
    formula(key, (c) => `ROUND((${c}${at.emptyKm}+${c}${at.loadedKm})*B${at[`${key}Rate`]},2)`, centsOf(key));
  }
  formula("driver", (c) => `ROUND(${c}${at.paidHours}*B${at.driverRate},2)`, centsOf("driver"));
  for (const key of ["tolls", "ferry", "parking", "other"] as const) both(key, (trip) => toCents(money(trip[key])) / 100);
  add("corrections", null, input.adjustmentsCents / 100, 0);
  formula("cash", (c) => `SUM(${c}${at.fuel}:${c}${at.corrections})`, [result.cashCents! / 100, result.alternative.cashCents! / 100]);
  for (const key of ["lease", "depreciation", "interest", "insurance", "overhead"]) {
    formula(key, (c) => `ROUND(${c}${at.daysUsed}*B${at[`${key}Rate`]},2)`, centsOf(key));
  }
  formula("full", (c) => `SUM(${c}${at.cash}:${c}${at.overhead})`, [result.fullCents! / 100, result.alternative.fullCents! / 100]);
  rows.push([]);
  add("alternativeIncome", toCents(money(input.alternativeIncome)) / 100);
  add("bookedReturn", input.returnBooked ? toCents(money(input.returnIncome)) / 100 : 0);
  add("margin", input.targetMargin);
  const price = (key: string, expression: string, cents: number) =>
    add(key, { formula: `MAX(0,${expression})`, value: Math.max(0, cents) / 100 });
  // Apply the floor after adding extra days, not to the intermediate difference.
  const walkAway = `C${at.cash}-B${at.bookedReturn}-(D${at.cash}-B${at.alternativeIncome})`;
  price("walkAway", walkAway, result.walkAwayCents!);
  price("walkAwayDays", `${walkAway}+IF(C${at.daysUsed}>D${at.daysUsed},ROUND(SUM(C${at.lease}:C${at.overhead})/C${at.daysUsed}*(C${at.daysUsed}-D${at.daysUsed}),2),0)`, result.walkAwayWithDaysCents!);
  price("target", `ROUNDUP(ROUND(C${at.full}/(1-B${at.margin}),6),2)-B${at.bookedReturn}`, result.targetCents!);
  return [{ name: "PHORA", widths: [42, 14, 14, 14], rows }];
}
export function siteSheets(project: SiteProject, comparison: Comparison, currency: string, label: Label): Sheet[] {
  const { outcome, trips } = comparison;
  if (outcome.kind === "invalid" || outcome.kind === "incomplete") throw new Error("incomplete comparison");
  const zones = project.zones.filter((zone) => zone.count > 0);
  const name = "Inputs";
  const inputs: Cell[][] = [
    ["PHORA", currency],
    [label("perKm"), project.perKm],
    [label("perHour"), project.perHour],
    [label("tollsCounted"), project.tollsInRate ? 0 : 1],
    [label("dropsPerTour"), project.countsAre === "drops" ? project.dropsPerTour : 1],
    [label("legs"), project.lanesAre === "one-way" ? 2 : 1],
    [label("spread"), project.spread],
    [],
    [label("zone"), label("count")],
    ...zones.map((zone): Cell[] => [zone.name, zone.count]),
  ];
  const [firstZone, lastZone] = [10, 9 + zones.length];
  const lanes: Cell[][] = [[label("site"), label("zone"), "km", label("hours"), label("toll"), label("perYear")]];
  for (const site of project.sites) {
    zones.forEach((zone, i) => {
      const lane = project.lanes.find((l) => l.site === site.name && l.zone === zone.name)!;
      const r = lanes.length + 1;
      const toll = project.tollsInRate ? 0 : lane.toll!;
      const legs = project.lanesAre === "one-way" ? 2 : 1;
      const perTour = project.countsAre === "drops" ? project.dropsPerTour : 1;
      lanes.push([site.name, zone.name, lane.km, lane.hours, lane.toll ?? 0, {
        formula: `${name}!$B$${firstZone + i}/${name}!$B$5*${name}!$B$6*(C${r}*${name}!$B$2+D${r}*${name}!$B$3+E${r}*${name}!$B$4)`,
        value: (zone.count / perTour) * legs * (lane.km! * project.perKm + lane.hours! * project.perHour + toll),
      }]);
    });
  }
  const byName = project.sites.map((site) => comparison.results.find((r) => r.name === site.name)!);
  const last = byName.length + 1;
  const results: Cell[][] = [
    ["", "rent", "transport", "total", "low", "high", "overCheapest"].map((key) => (key ? label(key) : label("site"))),
    ...byName.map((site, i): Cell[] => {
      const r = i + 2;
      const from = 2 + i * zones.length;
      const range = (sign: string) => `B${r}+C${r}*(1${sign}${name}!$B$7)^2`;
      return [
        site.name, site.rent,
        { formula: `SUM(Lanes!F${from}:F${from + zones.length - 1})`, value: site.transport },
        { formula: `B${r}+C${r}`, value: site.total },
        { formula: range("-"), value: site.low },
        { formula: range("+"), value: site.high },
        { formula: `D${r}-MIN(D$2:D$${last})`, value: site.total - Math.min(...byName.map((s) => s.total)) },
      ];
    }),
    [],
    [label("tripsPerYear"), { formula: `SUM(${name}!B${firstZone}:B${lastZone})/${name}!B5`, value: trips }],
    [],
    [label("requirements")],
    ...project.sites.flatMap((site) => site.requirements.map((r): Cell[] => [site.name, r.name, label(r.status)])),
  ];
  return [
    { name: "Result", widths: [30, ...Array.from({ length: 6 }, () => 18)], rows: results },
    { name, widths: [36, 14], rows: inputs },
    { name: "Lanes", widths: [20, 20, 10, 10, 10, 16], rows: lanes },
  ];
}
