import { affectsLeg, pairKey } from "./graph";
import { arcDistanceKm, haversineKm } from "./geo";
import { getZone, hazardEdgeZones, zoneContains, zones } from "./zones";
import { restrictions } from "./restrictions";
import type { Avoidance, BaseEdge, GeoNode, Mode, Zone } from "./types";
import type { BorderStatus } from "./borderStatus";
import type { ZoneCondition } from "./zoneConditions";
import type { PortActivity } from "./portActivity";
import type { Warning } from "./signals";
import { disputed } from "./coverage";
import { HAZARD_KIND_SOURCES, sourceFreshness, type FeedStatusData } from "./feedFreshness";

export interface Point { lon: number; lat: number }
export interface Place extends Point { name: string; incidentId?: string }
export interface Snapshot {
  hazards: Zone[];
  feeds: FeedStatusData;
  conditions: ZoneCondition[];
  ports: { asOf: string | null; ports: PortActivity[] };
  borders: BorderStatus[];
}
export interface Notice extends Avoidance {
  id: string;
  label: string;
  source: string;
  url: string;
  verifiedAt: string;
  effectiveAt: string;
  expiresAt: string;
  status: "closed" | "reopened" | "disrupted";
}
export interface Incident {
  id: string;
  label: string;
  status: Notice["status"] | "reported" | "unverified" | "forecast" | "restricted" | "signal" | "conflicting";
  source: string;
  at: string;
  modes: Mode[];
  point?: Point;
  rules: Avoidance[];
  history?: Notice[];
  warning?: Warning;
  areaOnly?: boolean;
  hazard?: Zone;
  untagged?: boolean;
  updates?: { at: string; source: string; label: string }[];
}
export type Network = Map<string, GeoNode>;

export function earlyWarnings(warnings: Warning[], nodes: Network, now: number): Incident[] {
  return warnings.map((w) => ({
    id: `signal:${w.id}`, warning: w, label: w.label, at: w.firstSeen,
    source: [...new Set(w.evidence.map((e) => e.source))].join(", "),
    status: Date.parse(w.until) > now ? "signal" : "unverified",
    point: location(w, nodes), rules: [{ key: w.key, target: w.target, mode: w.mode }], modes: [w.mode],
  }));
}
const modes: Mode[] = ["truck", "rail", "sea", "air"];
const sourceAlias: Record<string, string> = { storm: "nhc", navwarn: "nga", quake: "usgs" };
const DAY = 86_400_000;

export function zonePoint(zone: Zone): Point | undefined {
  if (zone.center) return { lon: zone.center[0], lat: zone.center[1] };
  const ring = zone.polygon;
  if (!ring?.length) return;
  return { lon: ring.reduce((s, p) => s + p[0], 0) / ring.length, lat: ring.reduce((s, p) => s + p[1], 0) / ring.length };
}

function location(rule: Avoidance, nodes: Network) {
  if (rule.target === "node") return nodes.get(rule.key);
  if (rule.target === "zone") {
    const z = getZone(rule.key);
    return z && zonePoint(z);
  }
  if (rule.target === "border") {
    const restriction = restrictions.find((r) => r.countries.length === 2 && pairKey(r.countries[0], r.countries[1]) === rule.key);
    const crossing = restriction && zones.find((z) => z.closedBy === restriction.id);
    return crossing && zonePoint(crossing);
  }
  const [a, b] = rule.key.split("|").map((key) => nodes.get(key));
  if (!a || !b) return;
  const delta = (b.lon - a.lon + 540) % 360 - 180;
  return { lon: (a.lon + delta / 2 + 540) % 360 - 180, lat: (a.lat + b.lat) / 2 };
}

/** Standing policy is not live confirmation. Do not put a border at a guessed midpoint. */
export function standingRestrictions(nodes: Network): Incident[] {
  return restrictions.filter((r) => !r.check).map((r) => {
    const rules = r.countries.flatMap((a) => (r.pairsWith ?? r.countries).filter((b) => r.pairsWith || a < b)
      .flatMap((b): Avoidance[] => r.modes.map((mode) => ({ mode, target: "border", key: pairKey(a, b) }))));
    return { id: `policy:${r.id}`, label: r.label, at: "", status: "restricted", source: "Standing civilian routing rule",
      rules, modes: r.modes, point: location(rules[0], nodes) };
  });
}

/** Only publisher-reviewed notices can close a link. Never infer a reopening from absence. */
export function readNotices(value: unknown, nodes: Network, now: number): Notice[] {
  if (!Array.isArray(value)) throw new Error("Expected an operations bulletin list");
  const countries = new Set([...nodes.values()].map((n) => n.country));
  return value.map((n: Notice) => {
    if (!n || ![n.id, n.label, n.source, n.url, n.key].every((v) => typeof v === "string" && v.trim())
      || !modes.includes(n.mode) || !["closed", "disrupted", "reopened"].includes(n.status)
      || ![n.verifiedAt, n.effectiveAt, n.expiresAt].every((v) => typeof v === "string" && /^\d{4}-\d\d-\d\dT.*(Z|[+-]\d\d:\d\d)$/.test(v) && Number.isFinite(Date.parse(v)))
      || Date.parse(n.verifiedAt) > now || Date.parse(n.expiresAt) <= Math.max(Date.parse(n.verifiedAt), Date.parse(n.effectiveAt))
      || new URL(n.url).protocol !== "https:") throw new Error("Invalid or undated operations bulletin");
    const pair = n.key.split("|");
    const zone = getZone(n.key);
    const valid = n.target === "zone" ? zone && !zone.hazardKind && (!zone.modes || zone.modes.includes(n.mode))
      : n.target === "node" ? nodes.has(n.key)
      : pair.length === 2 && pair[0] < pair[1] && pair.every((id) =>
        n.target === "leg" ? nodes.has(id) : n.target === "border" && countries.has(id));
    if (!valid) throw new Error(`Unknown operations target: ${n.key}`);
    return n;
  });
}

export function operations(notices: Notice[], nodes: Network, now: number): Incident[] {
  const groups = new Map<string, Notice[]>();
  for (const n of notices) {
    if (Date.parse(n.effectiveAt) > now) continue;
    const id = JSON.stringify([n.id, n.target, n.key, n.mode]);
    const history = groups.get(id) ?? [];
    if (!history.some((h) => h.verifiedAt === n.verifiedAt && h.source === n.source && h.status === n.status)) history.push(n);
    groups.set(id, history);
  }
  return [...groups].map(([id, history]) => {
    history.sort((a, b) => Date.parse(b.effectiveAt) - Date.parse(a.effectiveAt) ||
      Date.parse(b.verifiedAt) - Date.parse(a.verifiedAt) || Number(b.status === "closed") - Number(a.status === "closed"));
    const n = history[0];
    return {
      id, history, label: n.label, at: n.verifiedAt, source: n.source, modes: [n.mode], point: location(n, nodes),
      status: disputed(history, now).length ? "conflicting" : Date.parse(n.expiresAt) <= now ? "unverified" : n.status,
      rules: [{ target: n.target, mode: n.mode, key: n.key }],
    };
  });
}

export function observations(snapshot: Snapshot, nodes: Network, now: number): Incident[] {
  const reports: Incident[] = [];
  const sources = new Map(snapshot.feeds.sources.map((s) => [s.id, s]));
  for (const source of sources.values()) {
    for (const advisory of source.advisories ?? []) {
      reports.push({
        id: advisory.id, at: advisory.issued, source: source.label, label: advisory.label, modes: ["sea"], areaOnly: true,
        status: ["current", "partial"].includes(sourceFreshness(source, now)) ? "reported" : "unverified",
        rules: [{ target: "zone", key: advisory.area, mode: "sea" }],
      });
    }
  }
  for (const z of snapshot.hazards) {
    if (!z.detectedAt || !z.hazardKind) continue;
    const candidates = HAZARD_KIND_SOURCES[z.hazardKind] ?? [];
    const prefix = z.id.split("_")[0];
    const sourceId = sourceAlias[prefix] ?? (sources.has(prefix) ? prefix : candidates.length === 1 ? candidates[0] : undefined);
    const source = sourceId && sources.get(sourceId);
    const original = getZone(z.id);
    const stale = (z.activeUntil && Date.parse(z.activeUntil) <= now)
      || (source && ["stale", "unavailable"].includes(sourceFreshness(source, now)))
      || (!z.activeUntil && Date.parse(z.detectedAt) < now - 7 * DAY);
    reports.push({
      id: z.id, label: z.label, point: zonePoint(z), at: z.detectedAt, modes: z.modes ?? modes, hazard: z,
      untagged: !original || original.radiusKm !== z.radiusKm || original.center?.[0] !== z.center?.[0] || original.center?.[1] !== z.center?.[1],
      source: source ? source.label : z.hazardKind === "conflict" ? "UCDP" : z.id.split("_")[0].toUpperCase(),
      status: stale ? "unverified" : z.activeFrom && Date.parse(z.activeFrom) > now ? "forecast" : "reported",
      rules: (z.modes ?? modes).map((mode) => ({ target: "zone", key: z.id, mode })),
    });
  }
  function disruption(id: string, label: string, source: string, at: string, rules: Avoidance[], maxDays: number) {
    reports.push({ id, label, source, at, rules, modes: rules.map((r) => r.mode), point: location(rules[0], nodes),
      status: Date.parse(at) < now - maxDays * DAY ? "unverified" : "disrupted" });
  }
  for (const c of snapshot.conditions) {
    const z = getZone(c.zoneId);
    if (z) disruption(`condition:${c.zoneId}`, c.label, c.source, c.detectedAt,
      (z.modes ?? modes).map((mode) => ({ mode, target: "zone", key: z.id })), 2);
  }
  for (const port of snapshot.ports.ports) {
    if (port.label && snapshot.ports.asOf) disruption(`port:${port.nodeId}`, port.label, "IMF PortWatch", snapshot.ports.asOf,
      [{ target: "node", key: port.nodeId, mode: "sea" }], 21);
  }
  for (const b of snapshot.borders) {
    if (b.countries.length === 2 && b.modes.length) disruption(`border:${b.id}`, b.label, b.source, b.detectedAt,
      b.modes.map((mode) => ({ target: "border", key: pairKey(b.countries[0], b.countries[1]), mode })), 1);
  }
  return mergeReports(reports);
}

/** Merge only stable IDs or fully matching observations. Nearby fires need not be the same fire. */
export function mergeReports(reports: Incident[]): Incident[] {
  const byId = new Map<string, Incident>();
  const identities = new Map<string, string>();
  for (const event of reports.toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at))) {
    const fingerprint = event.hazard && JSON.stringify([event.hazard.hazardKind, event.at, event.label, event.modes,
      event.point, event.hazard.radiusKm, event.hazard.activeFrom, event.hazard.activeUntil]);
    const id = (fingerprint && identities.get(fingerprint)) || event.id;
    const first = byId.get(id);
    if (!first) {
      byId.set(id, { ...event, rules: [...event.rules] });
      if (fingerprint) identities.set(fingerprint, id);
      continue;
    }
    const updates = first.updates ??= [{ at: first.at, source: first.source, label: first.label }];
    if (!updates.some((u) => u.source === event.source && u.at === event.at && u.label === event.label)) {
      updates.push({ at: event.at, source: event.source, label: event.label });
    }
    if (id !== event.id) first.rules.push(...event.rules);
  }
  return [...byId.values()];
}

export function nearby(report: Incident, point: Point, radius: number) {
  const zone = report.rules[0]?.target === "zone" && !report.hazard ? getZone(report.rules[0].key) : report.hazard;
  return !!(zone && zoneContains(zone, point.lon, point.lat)) ||
    !!report.point && haversineKm(report.point, point) <= radius + (zone?.radiusKm ?? 0);
}

export function exposed(report: Incident, leg: BaseEdge, nodes: Network): boolean {
  if (!report.modes.includes(leg.mode)) return false;
  const a = nodes.get(leg.from);
  const b = nodes.get(leg.to);
  if (!a || !b) return false;
  if (report.warning?.kind.startsWith("queue:") && b.country !== "United States") return false;
  if (!report.hazard) return report.rules.some((rule) => affectsLeg(rule, leg, a, b));
  // Newly published footprints have no build-time tags yet. Test the entire
  // lane, not just its endpoints, without applying the old footprint's tags.
  if (report.untagged && report.point && report.hazard.radiusKm !== undefined) {
    let start: Point = a;
    for (const [lon, lat] of leg.via ?? []) {
      const end = { lon, lat };
      if (arcDistanceKm(report.point, start, end) <= report.hazard.radiusKm) return true;
      start = end;
    }
    return arcDistanceKm(report.point, start, b) <= report.hazard.radiusKm;
  }
  const tags = hazardEdgeZones[`${a.id}|${b.id}|${leg.mode}`] ?? hazardEdgeZones[`${b.id}|${a.id}|${leg.mode}`];
  return report.rules.some(({ key, mode }) => mode === leg.mode && (Object.hasOwn(tags ?? {}, key) || Object.hasOwn(leg.zones ?? {}, key)))
    || nearby(report, a, 0) || nearby(report, b, 0);
}
