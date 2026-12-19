import chokepointsData from "../data/chokepoints.json";
import { getZone, hazardZones, zoneActiveAt, zoneContains, zones } from "./zones";
import { haversineKm } from "./geo";
import type { Zone } from "./types";

export interface ChokepointReading {
  zoneId: string;
  name: string;
  /** Last day covered. */
  asOf: string;
  /** Median transits a day over the latest week. */
  recent: number;
  /** Two-year median. */
  baseline: number;
  /** Oldest first, one value per day, ending at `asOf`. */
  daily: number[];
}

export type WarRiskTier = "low" | "elevated" | "high" | "critical";
export type CorridorStatus = "normal" | "strained" | "disrupted";

export interface Corridor extends ChokepointReading {
  warRisk: WarRiskTier;
  /** Attack reports and navigational warnings in force inside the zone. */
  incidents: number;
  /** 0-100. */
  disruption: number;
  status: CorridorStatus;
}

/** Read off the zone's curated security score, so the tier can never disagree with what routing charges. */
export function warRiskTier(security: number): WarRiskTier {
  if (security < 20) return "critical";
  if (security < 35) return "high";
  if (security < 60) return "elevated";
  return "low";
}

/** The most standing threat and live incidents can each contribute. Together they stay short of "disrupted": a dangerous strait that ships still use is not shut, and only missing traffic says it is. */
const THREAT_WEIGHT = 0.4;
const INCIDENT_WEIGHT = 0.08;
const MAX_INCIDENT_WEIGHT = 0.3;

/**
 * One 0-100 figure per corridor from three separate kinds of trouble: traffic
 * missing against its own two-year median, live incidents, and standing threat.
 *
 * They combine like independent failure odds rather than as a sum or an
 * average, so each one raises the score, none can push it past 100, and a calm
 * reading on one never hides an alarm on another.
 *
 * It is a summary to read, not an input to routing: the shortfall, the incident
 * zones and the security score each already price a leg on their own, and
 * charging for this as well would count them all twice.
 */
export function disruptionScore(recent: number, baseline: number, security: number, incidents: number): number {
  const shortfall = baseline > 0 ? Math.max(0, 1 - recent / baseline) : 0;
  const threat = THREAT_WEIGHT * (1 - security / 100);
  const live = Math.min(MAX_INCIDENT_WEIGHT, INCIDENT_WEIGHT * incidents);
  return Math.round(100 * (1 - (1 - shortfall) * (1 - threat) * (1 - live)));
}

export function corridorStatus(score: number): CorridorStatus {
  if (score >= 60) return "disrupted";
  if (score >= 35) return "strained";
  return "normal";
}

const isIncident = (zone: Zone) => zone.hazardKind === "shipattack" || zone.hazardKind === "navwarning";

/** Every monitored chokepoint, most disrupted first. */
export function corridorsAt(readings: ChokepointReading[], now: number): Corridor[] {
  const live = hazardZones.filter((z) => isIncident(z) && zoneActiveAt(z, now));
  return readings
    .flatMap((reading) => {
      const zone = getZone(reading.zoneId);
      if (!zone) return [];
      const incidents = live.filter((z) => z.center && zoneContains(zone, ...z.center)).length;
      const disruption = disruptionScore(reading.recent, reading.baseline, zone.security, incidents);
      return [{ ...reading, warRisk: warRiskTier(zone.security), incidents, disruption, status: corridorStatus(disruption) }];
    })
    .sort((a, b) => b.disruption - a.disruption);
}

export interface LandCorridor {
  zoneId: string;
  name: string;
  warRisk: WarRiskTier;
  /** Conflicts, floods, storms, quakes and fires reaching the crossing. */
  incidents: number;
  /** Shut by a curated border closure. */
  closed: boolean;
  disruption: number;
  status: CorridorStatus;
}

/** A hazard this close to a crossing affects the roads and lines that feed it. */
const APPROACH_KM = 50;

/** Road and rail bottlenecks, most disrupted first. With no traffic counts to go on, only a border closure can put one at 100. */
export function landCorridorsAt(now: number): LandCorridor[] {
  const live = hazardZones.filter(
    (z) => zoneActiveAt(z, now) && (z.modes === undefined || z.modes.includes("truck") || z.modes.includes("rail")),
  );
  return zones
    .filter((z) => z.landChokepoint && z.polygon)
    .map((zone) => {
      const ring = zone.polygon!;
      const center = {
        lon: ring.reduce((sum, [lon]) => sum + lon, 0) / ring.length,
        lat: ring.reduce((sum, [, lat]) => sum + lat, 0) / ring.length,
      };
      const incidents = live.filter(
        (z) =>
          z.center &&
          haversineKm(center, { lon: z.center[0], lat: z.center[1] }) <= (z.radiusKm ?? 0) + APPROACH_KM,
      ).length;
      const closed = zone.closedBy !== undefined;
      const disruption = closed ? 100 : disruptionScore(1, 1, zone.security, incidents);
      return {
        zoneId: zone.id, name: zone.label, warRisk: warRiskTier(zone.security), incidents, closed, disruption,
        status: corridorStatus(disruption),
      };
    })
    .sort((a, b) => b.disruption - a.disruption);
}

export const landCorridors = landCorridorsAt(Date.now());

export const corridors = corridorsAt(chokepointsData as ChokepointReading[], Date.now());
const byZone = new Map(corridors.map((c) => [c.zoneId, c]));
export const corridorFor = (zoneId: string): Corridor | undefined => byZone.get(zoneId);
