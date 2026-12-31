/**
 * Tropical cyclones, floods, wildfires and volcanic eruptions from GDACS, filtered to the
 * Orange/Red alert levels so only events big enough to disrupt freight carry.
 * Keyless.
 *
 * Radii are alert-level buckets rather than the real footprint — the list
 * endpoint gives a centroid, not a geometry.
 *
 * `modes` is what makes these useful: a cyclone is a sea problem, a flood is a
 * road and rail problem. Volcanoes warn every mode without proving closure.
 */
import { round3 } from "./sphere.mjs";

export const GDACS_FEED =
  "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC;FL;VO;WF&alertlevel=Orange;Red";

export const TYPES = {
  TC: { kind: "cyclone", modes: ["sea"], radiusKm: { Orange: 300, Red: 500 }, surchargeEurPerKm: 3.5, security: 25 },
  FL: { kind: "flood", modes: ["truck", "rail"], radiusKm: { Orange: 80, Red: 150 }, surchargeEurPerKm: 2.6, security: 30 },
  WF: { kind: "wildfire", modes: ["truck", "rail"], radiusKm: { Orange: 30, Red: 60 }, surchargeEurPerKm: 1.7, security: 20 },
  VO: { kind: "volcano", modes: undefined, radiusKm: { Orange: 50, Red: 100 }, surchargeEurPerKm: 4.4, security: 20 },
};

export function disasterZones(geojson) {
  if (!Array.isArray(geojson?.features)) throw new Error("Invalid GDACS response");

  const zones = [];
  for (const feature of geojson.features ?? []) {
    const props = feature.properties ?? {};
    const spec = TYPES[props.eventtype];
    if (!spec) continue;
    // The search endpoint returns a rolling history, most of it long over.
    // GDACS's own `iscurrent` flag is the authority on what is still running —
    // an event's `todate` can be in the past while the situation continues.
    if (String(props.iscurrent) !== "true") continue;

    const [lon, lat] = feature.geometry?.coordinates ?? [];
    if (typeof lon !== "number" || typeof lat !== "number") continue;

    const zone = {
      id: `gdacs_${props.eventtype}_${props.eventid}`.toLowerCase(),
      label: `${props.name || props.description || spec.kind} (${props.alertlevel} alert)`,
      security: spec.security,
      access: "hazard",
      surchargeEurPerKm: spec.surchargeEurPerKm,
      tollEur: 0,
      hazardKind: spec.kind,
      detectedAt: new Date(props.datemodified ?? props.fromdate ?? Date.now()).toISOString(),
      center: [round3(lon), round3(lat)],
      radiusKm: spec.radiusKm[props.alertlevel] ?? spec.radiusKm.Orange,
    };
    if (spec.modes) zone.modes = spec.modes;
    zones.push(zone);
  }
  return zones;
}

export function dropDuplicateCyclones(zones, distanceKm) {
  const tracked = zones.filter((z) => z.hazardKind === "cyclone" && /^(storm|jtwc)_/.test(z.id) && !z.forecast);
  const distance = (a, b) => distanceKm({ lon: a.center[0], lat: a.center[1] }, { lon: b.center[0], lat: b.center[1] });
  return zones.filter((z) => {
    if (z.id.startsWith("gdacs_tc_")) return !tracked.some((t) => distance(z, t) < 500);
    if (z.id.startsWith("gdacs_wf_")) return !zones.some((t) => t.id.startsWith("fire_") &&
      Date.parse(t.activeUntil) > Date.now() && distance(z, t) <= t.radiusKm);
    return true;
  });
}
