import type { Avoidance, PriceParts, BaseEdge, CostsConfig, DistanceTier, GeoNode, Mode } from "./types";
import { haversineKm } from "./geo";
import { economicIndex } from "./indices";
import { getZone, seasonalDelay } from "./zones";
import { liveDelay } from "./zoneConditions";
import { breakOfGauge } from "./railGauge";

export const HUB = "HUB";

/**
 * A transfer at Rotterdam and one at Lagos used to cost the same flat overhead.
 * The economic score stands in for port/customs efficiency: a weak hub mostly
 * costs you time (demurrage, clearance) and somewhat more money (handling,
 * informal fees), while a strong one clears cargo faster than the baseline.
 */
function hubFactors(node: GeoNode | undefined, cfg: CostsConfig["hub"]) {
  if (!node) return { eur: 1, hours: 1 };
  const efficiency = economicIndex(node.id, node.country) / 100;
  return {
    eur: cfg.maxFeeFactor + (cfg.minFeeFactor - cfg.maxFeeFactor) * efficiency,
    hours: cfg.maxDwellFactor + (cfg.minDwellFactor - cfg.maxDwellFactor) * efficiency,
  };
}

export interface LegInfo {
  from: string;
  to: string;
  mode: Mode;
  distanceKm: number;
  /** The edge's price split up, for one pricing unit. */
  parts: PriceParts;
  via?: [number, number][];
  zones?: Record<string, number>;
  /** `[from, to]` gauge in mm when this rail leg crosses a break of gauge. */
  breakOfGauge?: [number, number];
  /** Label of the live border congestion slowing this leg down, if any. */
  borderDelay?: string;
}

export interface AdjEdge {
  to: string;
  eur: number;
  hours: number;
  isLoad: boolean;
  leg?: LegInfo;
}

export interface Graph {
  adjacency: Map<string, AdjEdge[]>;
}

export function stateKey(nodeId: string, mode: Mode | typeof HUB): string {
  return `${nodeId}#${mode}`;
}

/**
 * Each hub is modeled as one "state node" per transport mode used there, plus a
 * neutral HUB state. Traveling requires loading from HUB onto a mode (paying that
 * mode's overhead) and unloading back to HUB (free) before switching modes. This
 * keeps Dijkstra itself mode-agnostic: mode-transfer penalties fall naturally out
 * of the graph shape instead of needing special-cased search logic.
 */
/** Everything that can close a leg off or make it dearer than its distance suggests. */
export interface AccessRules {
  avoid?: Avoidance[];
  blockedZones: Set<string>;
  isBorderClosed: (fromCountry: string, toCountry: string, mode: Mode) => unknown;
  /** Departure month, for seasonal delays. */
  month?: number;
  /** Zones outside their validity window for this journey, ignored for blocking, surcharge and delay. */
  isZoneInEffect?: (id: string) => boolean;
  /** Whether reciprocal closures (`Zone.closedToCountries`) bite. Defense cargo ignores them, like closed borders. */
  respectOverflightBans?: boolean;
  /** Live congestion at a border, which slows a leg down without ever closing it. */
  borderDelay?: (fromCountry: string, toCountry: string, mode: Mode) => { label: string; delayHours: number } | undefined;
  /** How much longer than usual cargo takes to pass through a seaport right now; 1 = normal. */
  portDwell?: (nodeId: string) => number;
}

const OPEN: AccessRules = { blockedZones: new Set(), isBorderClosed: () => undefined };

export const pairKey = (a: string, b: string) => a < b ? `${a}|${b}` : `${b}|${a}`;

export function affectsLeg({ mode, target, key }: Avoidance, edge: BaseEdge, a: GeoNode, b: GeoNode) {
  if (edge.mode !== mode) return false;
  switch (target) {
    case "node": return a.id === key || b.id === key;
    case "leg": return pairKey(a.id, b.id) === key;
    case "zone": return Object.hasOwn(edge.zones ?? {}, key);
    case "border": return pairKey(a.country, b.country) === key;
  }
}

/** Tariffs taper with distance, so each bracket of km is billed at its own multiplier. */
function taperedEur(distanceKm: number, eurPerKm: number, tiers: DistanceTier[]): number {
  let remaining = distanceKm;
  let previous = 0;
  let eur = 0;
  for (const tier of tiers) {
    if (remaining <= 0) break;
    const bracket = tier.km === null ? remaining : Math.min(remaining, tier.km - previous);
    eur += bracket * eurPerKm * tier.multiplier;
    remaining -= bracket;
    previous = tier.km ?? previous;
  }
  return eur;
}

export function buildGraph(
  nodes: GeoNode[],
  edges: BaseEdge[],
  costs: CostsConfig,
  allowedModes: Set<Mode>,
  access: AccessRules = OPEN,
): Graph {
  const nodeById = new Map(nodes.map((n) => [n.id, n]));
  const adjacency = new Map<string, AdjEdge[]>();
  const modesAtNode = new Map<string, Set<Mode>>();

  const addEdge = (from: string, edge: AdjEdge) => {
    if (!adjacency.has(from)) adjacency.set(from, []);
    adjacency.get(from)!.push(edge);
  };

  const registerMode = (nodeId: string, mode: Mode) => {
    if (!modesAtNode.has(nodeId)) modesAtNode.set(nodeId, new Set());
    modesAtNode.get(nodeId)!.add(mode);
  };

  for (const e of edges) {
    if (!allowedModes.has(e.mode)) continue;
    const inEffect = access.isZoneInEffect ?? (() => true);
    const zoneEntries = Object.entries(e.zones ?? {}).filter(([id]) => inEffect(id));
    if (zoneEntries.some(([id]) => access.blockedZones.has(id))) continue;
    const a = nodeById.get(e.from);
    const b = nodeById.get(e.to);
    if (!a || !b) continue;
    if (access.avoid?.length && access.avoid.some((rule) => affectsLeg(rule, e, a, b))) continue;
    if (access.isBorderClosed(a.country, b.country, e.mode)) continue;

    // Restricted airspace lengthens a flight rather than deleting it: the
    // aircraft routes around. Blocking the leg instead left whole city pairs
    // unreachable — every great circle from the Gulf to Tokyo clips somewhere
    // restricted — when what really happens is simply a longer flight.
    //
    // A reciprocal ban only bites when *both* ends are on its list. Carriers
    // on a lane are generally from one end or the other, and a shipper buys
    // the cheapest capacity going: Frankfurt–Delhi is flown straight over
    // Russia by the Indian operator even though the German one must divert,
    // while Helsinki–Tokyo has no such option because both ends are banned.
    // Defense cargo ignores the lot, as it does closed borders.
    //
    // Several restricted airspaces on one leg are usually one contiguous block
    // (Iran, the Gulf, Saudi Arabia, Yemen), and a diversion goes round the
    // block once. Multiplying their factors charged Astana–Maseru 21% extra
    // distance, enough that hopping through the block (landing *inside* it
    // pays its factor on only a short leg) looked shorter than flying round
    // it. So the largest detour counts in full and each further one adds a
    // quarter of its own.
    let airspaceDetour = 1;
    if (access.respectOverflightBans !== false) {
      const extras: number[] = [];
      for (const [id] of zoneEntries) {
        const zone = getZone(id);
        if (!zone?.detourFactor) continue;
        const closedTo = zone.closedToCountries;
        if (closedTo && !(closedTo.includes(a.country) && closedTo.includes(b.country))) continue;
        extras.push(zone.detourFactor - 1);
      }
      extras.sort((x, y) => y - x);
      airspaceDetour = 1 + (extras[0] ?? 0) + extras.slice(1).reduce((sum, extra) => sum + extra * 0.25, 0);
    }

    const modeCfg = costs.modes[e.mode];
    const routePoints = [a, ...(e.via ?? []).map(([lon, lat]) => ({ lon, lat })), b];
    const routeDistanceKm = routePoints.slice(1).reduce(
      (sum, point, index) => sum + haversineKm(routePoints[index], point),
      0,
    );
    const distanceKm = routeDistanceKm * modeCfg.detourFactor * airspaceDetour;
    const tolls = zoneEntries.reduce((sum, [id]) => sum + (getZone(id)?.tollEur ?? 0), 0);
    const surcharges = zoneEntries.reduce((sum, [id, km]) => sum + km * (getZone(id)?.surchargeEurPerKm ?? 0), 0);
    // Track gauge is fixed infrastructure, so a rail leg between incompatible
    // networks isn't just a border crossing: every container comes off one
    // train and onto another before it goes on.
    const gauge = e.mode === "rail" ? breakOfGauge(a, b) : null;
    const gaugeEur = gauge ? costs.rail.breakOfGaugeEur : 0;
    const gaugeHours = gauge ? costs.rail.breakOfGaugeHours : 0;

    // Queueing at a congested border costs time, not money: the driver waits.
    const congestion = access.borderDelay?.(a.country, b.country, e.mode);

    // Two independent slowdowns on the zones a leg crosses: what the corridor
    // is normally like this month, and what it measurably is right now.
    const crossedZones = zoneEntries.map(([id]) => id);
    const conditions = seasonalDelay(crossedZones, access.month) * liveDelay(crossedZones);

    const parts: PriceParts = {
      freight: taperedEur(distanceKm, modeCfg.eurPerKm, costs.distanceTiers),
      handling: gaugeEur + (modeCfg.legEur ?? 0),
      tolls,
      surcharges,
    };
    const eur = parts.freight + parts.handling + tolls + surcharges;
    const hours =
      (distanceKm / modeCfg.kmPerHour) * conditions + gaugeHours + (congestion?.delayHours ?? 0) + (modeCfg.legHours ?? 0);

    registerMode(a.id, e.mode);
    registerMode(b.id, e.mode);

    addEdge(stateKey(a.id, e.mode), {
      to: stateKey(b.id, e.mode),
      eur,
      hours,
      isLoad: false,
      leg: {
        from: a.id,
        to: b.id,
        mode: e.mode,
        distanceKm,
        parts,
        via: e.via,
        zones: e.zones ? Object.fromEntries(zoneEntries) : undefined,
        breakOfGauge: gauge ?? undefined,
        borderDelay: congestion?.label,
      },
    });
    addEdge(stateKey(b.id, e.mode), {
      to: stateKey(a.id, e.mode),
      eur,
      hours,
      isLoad: false,
      leg: {
        from: b.id,
        to: a.id,
        mode: e.mode,
        distanceKm,
        parts,
        via: e.via?.toReversed(),
        zones: e.zones ? Object.fromEntries(zoneEntries) : undefined,
        breakOfGauge: gauge ? [gauge[1], gauge[0]] : undefined,
        borderDelay: congestion?.label,
      },
    });
  }

  for (const [nodeId, modes] of modesAtNode) {
    const factors = hubFactors(nodeById.get(nodeId), costs.hub);
    for (const mode of modes) {
      const modeCfg = costs.modes[mode];
      const hubHours = modeCfg.hubHours * factors.hours;
      // A disrupted port holds cargo up whether it is being loaded or landed.
      // Unloading is otherwise free here, so the extra wait is charged both ways
      // or a blocked destination port would look like no problem at all.
      const portWait = mode === "sea" ? hubHours * ((access.portDwell?.(nodeId) ?? 1) - 1) : 0;
      addEdge(stateKey(nodeId, HUB), {
        to: stateKey(nodeId, mode),
        eur: modeCfg.hubEur * factors.eur,
        hours: hubHours + portWait,
        isLoad: true,
      });
      addEdge(stateKey(nodeId, mode), {
        to: stateKey(nodeId, HUB),
        eur: 0,
        hours: portWait,
        isLoad: false,
      });
    }
  }

  return { adjacency };
}

/** Modes actually reachable at each node across the full curated + generated edge set, ignoring any user mode filter — used for "what's available here" display, not for pathfinding. */
export function computeAvailableModes(nodes: GeoNode[], edges: BaseEdge[]): Map<string, Set<Mode>> {
  const nodeIds = new Set(nodes.map((n) => n.id));
  const modesAtNode = new Map<string, Set<Mode>>();
  const register = (nodeId: string, mode: Mode) => {
    if (!modesAtNode.has(nodeId)) modesAtNode.set(nodeId, new Set());
    modesAtNode.get(nodeId)!.add(mode);
  };
  for (const e of edges) {
    if (!nodeIds.has(e.from) || !nodeIds.has(e.to)) continue;
    register(e.from, e.mode);
    register(e.to, e.mode);
  }
  return modesAtNode;
}
