/**
 * Compares sites by rent plus transport. It only names a winner when every lane
 * is there and the lead survives the low and high cases; otherwise it says why not.
 */

export type RequirementStatus = "pass" | "fail" | "unverified";

export interface Site {
  name: string;
  annualRent: number | null;
  requirements: { name: string; status: RequirementStatus }[];
}

export interface DemandZone {
  name: string;
  /** Per year, in whatever `countsAre` says. */
  count: number;
}

/** One vehicle trip. Null is unknown. */
export interface Lane {
  site: string;
  zone: string;
  km: number | null;
  hours: number | null;
  toll: number | null;
}

export interface SiteProject {
  sites: Site[];
  zones: DemandZone[];
  lanes: Lane[];
  /** Money per km and per hour, in one currency the user chooses. */
  perKm: number;
  perHour: number;
  /** The rate per km already pays the tolls, as many carrier rates do. */
  tollsInRate: boolean;
  /** Whether a count is one vehicle leaving and coming back, or one delivery among several on a tour. */
  countsAre: "round-trips" | "drops";
  dropsPerTour: number;
  /** Whether lane figures cover the way there, or there and back. */
  lanesAre: "one-way" | "round-trip";
  /** Low and high cases: this share off and on for trips and for transport costs. */
  spread: number;
  /** A lead smaller than this share of the total is a tie. */
  tieShare: number;
  /** Longest one-way lane that still arrives on time, in hours; null when not a requirement. */
  maxLaneHours: number | null;
}

export interface SiteResult {
  name: string;
  rent: number;
  transport: number;
  total: number;
  low: number;
  high: number;
  /** Share of demand within the time limit; null without one. */
  onTime: number | null;
}

export interface BreakEven {
  /** Rent at which the runner-up draws level. Can be below zero: then no rent makes up for it. */
  runnerUpRent: number;
  /** Trips a year at which the two cost the same; null when one is better at any volume. */
  trips: number | null;
  /** Extra minutes a trip from the runner-up may take and still draw level; negative means it has to be quicker. */
  minutes: number | null;
}

export type Outcome =
  | { kind: "invalid"; problems: string[] }
  | { kind: "incomplete"; missing: MissingLane[]; missingRent: string[]; demandShare: number }
  | { kind: "tie" | "lead"; leader: string; runnerUp: string; difference: number; breakEven: BreakEven };

export interface MissingLane {
  site: string;
  zone: string;
  what: ("lane" | "km" | "hours" | "toll")[];
}

export interface Comparison {
  /** Complete sites only, cheapest first. */
  results: SiteResult[];
  outcome: Outcome;
  failed: { site: string; names: string[] }[];
  unverified: { site: string; names: string[] }[];
  /** Vehicle trips a year. */
  trips: number;
}

export function problemsIn(project: SiteProject): string[] {
  const problems: string[] = [];
  const duplicates = (names: string[]) => [...new Set(names.filter((name, i) => names.indexOf(name) !== i))];
  for (const name of duplicates(project.sites.map((s) => s.name))) problems.push(`site: ${name}`);
  for (const name of duplicates(project.zones.map((z) => z.name))) problems.push(`zone: ${name}`);
  for (const key of duplicates(project.lanes.map((l) => `${l.site} – ${l.zone}`))) problems.push(`lane: ${key}`);
  if (project.sites.length < 2) problems.push("sites < 2");
  if (!project.zones.some((z) => z.count > 0)) problems.push("zones");
  const bad = (value: number) => !(Number.isFinite(value) && value >= 0);
  if (bad(project.perKm) || bad(project.perHour) || project.zones.some((z) => bad(z.count))) problems.push("rates");
  if (project.countsAre === "drops" && !(project.dropsPerTour >= 1)) problems.push("drops per tour");
  if (!(project.spread >= 0 && project.spread < 1) || bad(project.tieShare)) problems.push("range");
  return problems;
}

export function compareSites(project: SiteProject): Comparison {
  const { sites, zones } = project;
  const withStatus = (status: RequirementStatus) =>
    sites
      .map((site) => ({ site: site.name, names: site.requirements.filter((r) => r.status === status).map((r) => r.name) }))
      .filter(({ names }) => names.length > 0);
  const base = { failed: withStatus("fail"), unverified: withStatus("unverified") };
  const problems = problemsIn(project);
  if (problems.length > 0) return { ...base, results: [], trips: 0, outcome: { kind: "invalid", problems } };

  const perTour = project.countsAre === "drops" ? project.dropsPerTour : 1;
  const legs = project.lanesAre === "one-way" ? 2 : 1;
  const needed = zones.filter((zone) => zone.count > 0);
  const demand = needed.reduce((sum, zone) => sum + zone.count, 0);
  const trips = demand / perTour;

  const missing: MissingLane[] = [];
  const priced = sites.map((site) => {
    let [km, hours, toll, onTime] = [0, 0, 0, 0];
    let complete = site.annualRent !== null;
    for (const zone of needed) {
      const lane = project.lanes.find((l) => l.site === site.name && l.zone === zone.name);
      const what: MissingLane["what"] = lane
        ? (["km", "hours", "toll"] as const).filter((key) => lane[key] === null && !(key === "toll" && project.tollsInRate))
        : ["lane"];
      if (!lane || what.length > 0) {
        missing.push({ site: site.name, zone: zone.name, what });
        complete = false;
        continue;
      }
      const count = zone.count / perTour;
      km += count * lane.km! * legs;
      hours += count * lane.hours! * legs;
      toll += project.tollsInRate ? 0 : count * lane.toll! * legs;
      if (project.maxLaneHours !== null && (lane.hours! * legs) / 2 <= project.maxLaneHours) onTime += zone.count;
    }
    const byKm = km * project.perKm + toll;
    const transport = byKm + hours * project.perHour;
    const rent = site.annualRent ?? 0;
    const at = (change: number) => rent + transport * (1 + change) ** 2;
    return {
      complete, byKm,
      result: {
        name: site.name, rent, transport, total: rent + transport, low: at(-project.spread), high: at(project.spread),
        onTime: project.maxLaneHours === null ? null : onTime / demand,
      } satisfies SiteResult,
    };
  });
  const ranked = priced.filter((p) => p.complete).toSorted((a, b) => a.result.total - b.result.total);
  const results = ranked.map((p) => p.result);

  if (ranked.length < sites.length) {
    const affected = new Set(missing.map((m) => m.zone));
    return {
      ...base, results, trips,
      outcome: {
        kind: "incomplete", missing,
        missingRent: sites.filter((s) => s.annualRent === null).map((s) => s.name),
        demandShare: needed.filter((z) => affected.has(z.name)).reduce((sum, z) => sum + z.count, 0) / demand,
      },
    };
  }

  // A site that fails a requirement can be cheapest and still not be a choice.
  const failing = new Set(base.failed.map((f) => f.site));
  const eligible = ranked.filter((p) => !failing.has(p.result.name));
  if (eligible.length < 2) {
    return { ...base, results, trips, outcome: { kind: "invalid", problems: ["fewer than two sites pass the requirements"] } };
  }
  const [first, second] = eligible;
  const [a, b] = [first.result, second.result];
  const rentGap = a.rent - b.rent;
  const tripGap = (b.transport - a.transport) / trips;
  const evenTrips = tripGap === 0 ? null : rentGap / tripGap;
  // The same case applies to every site at once, so the cases are compared like with like.
  const leadHolds = eligible.slice(1).every(({ result }) => a.low < result.low && a.high < result.high);
  const difference = b.total - a.total;
  return {
    ...base, results, trips,
    outcome: {
      kind: leadHolds && difference >= project.tieShare * a.total ? "lead" : "tie",
      leader: a.name, runnerUp: b.name, difference,
      breakEven: {
        runnerUpRent: b.rent - difference,
        trips: evenTrips !== null && evenTrips > 0 ? evenTrips : null,
        minutes: project.perHour > 0 ? ((rentGap - (second.byKm - first.byKm)) / trips / project.perHour) * 60 : null,
      },
    },
  };
}
