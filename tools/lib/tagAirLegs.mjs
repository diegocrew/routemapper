/**
 * Which air legs cross which air-scoped hazard zones (volcanic ash, today).
 *
 * Air legs are generated at runtime (engine/airEdges.ts) as a full mesh over
 * the curated nodes, so there is no edge file to walk. The mesh is
 * deterministic from nodes.json, though, so it is rebuilt here in the same
 * order and each leg sampled along its great circle — the path an aircraft
 * flies, not the rhumb line the surface taggers use.
 *
 * Only zones that name `air` in `modes` are considered. A zone with no `modes`
 * applies to every surface mode but has never been charged to aircraft, and
 * sweeping those in here would quietly start doing so for every wildfire.
 *
 * The result merges into hazardEdgeZones.json under the same
 * `from|to|air` keys the engine already looks up. Only legs that hit
 * something are written, which for a handful of ash clouds is a few hundred.
 */
import { contains, createZoneGrid } from "./geo.mjs";
import { readCuratedNodes } from "./nodes.mjs";
import { greatCirclePoint, haversineKm } from "../landGrid.mjs";

const STEP_KM = 50; // an ash cloud is tens to hundreds of km across

export function tagAirLegsWithZones(root, zones) {
  const airZones = zones.filter((zone) => zone.modes?.includes("air"));
  if (airZones.length === 0) return {};
  const grid = createZoneGrid(airZones);
  const hubs = readCuratedNodes(root);

  const tags = {};
  for (let i = 0; i < hubs.length; i++) {
    for (let j = i + 1; j < hubs.length; j++) {
      const a = hubs[i];
      const b = hubs[j];
      const legKm = haversineKm(a, b);
      const steps = Math.max(1, Math.ceil(legKm / STEP_KM));
      const stepKm = legKm / steps;
      let km = null;
      for (let s = 0; s < steps; s++) {
        const p = greatCirclePoint(a, b, (s + 0.5) / steps);
        for (const zone of grid.at(p.lon, p.lat)) {
          if (!contains(zone, p.lon, p.lat)) continue;
          km ??= {};
          km[zone.id] = (km[zone.id] ?? 0) + stepKm;
        }
      }
      if (!km) continue;
      tags[`${a.id}|${b.id}|air`] = Object.fromEntries(
        Object.entries(km).sort(([x], [y]) => x.localeCompare(y)).map(([id, value]) => [id, Math.round(value)]),
      );
    }
  }
  return tags;
}
