/**
 * Earthquakes from the USGS 7-day feed. Keyless.
 *
 * Magnitude threshold and the radius-by-magnitude table are deliberate
 * approximations — a rough felt-shaking bucket table, not a seismological
 * model.
 */
import { haversineKm, round3 } from "./sphere.mjs";

export const USGS_FEED = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson";
export const emscFeed = (now) => `https://www.seismicportal.eu/fdsnws/event/1/query?format=json&minmag=5.5&starttime=${new Date(now - 7 * 86400000).toISOString().slice(0, 19)}`;
const MIN_MAGNITUDE = 5.5; // below this, unlikely to disrupt a port/airport/rail hub
const SURCHARGE_EUR_PER_KM = 4.4;

const RADIUS_KM = [
  { min: 5.5, max: 6.0, km: 60 },
  { min: 6.0, max: 7.0, km: 120 },
  { min: 7.0, max: 8.0, km: 220 },
  { min: 8.0, max: Infinity, km: 350 },
];

const radiusFor = (magnitude) =>
  RADIUS_KM.find((b) => magnitude >= b.min && magnitude < b.max)?.km ?? RADIUS_KM[RADIUS_KM.length - 1].km;

export function earthquakeZones(geojson) {
  if (!Array.isArray(geojson?.features)) throw new Error("Invalid USGS response");

  const zones = [];
  for (const feature of geojson.features ?? []) {
    const magnitude = feature.properties?.mag;
    if (typeof magnitude !== "number" || magnitude < MIN_MAGNITUDE) continue;
    const [lon, lat] = feature.geometry?.coordinates ?? [];
    if (typeof lon !== "number" || typeof lat !== "number") continue;

    zones.push({
      id: `quake_${feature.id}`,
      label: `M${magnitude.toFixed(1)} earthquake — ${feature.properties.place ?? "location unknown"}`,
      security: 20,
      access: "hazard",
      surchargeEurPerKm: SURCHARGE_EUR_PER_KM,
      tollEur: 0,
      hazardKind: "earthquake",
      detectedAt: new Date(feature.properties.time).toISOString(),
      center: [round3(lon), round3(lat)],
      radiusKm: radiusFor(magnitude),
    });
  }
  return zones;
}

export function emscZones(data) {
  if (!Array.isArray(data?.features) || !data.features.length) throw new Error("Empty or invalid EMSC weekly response");
  const features = data.features.map(({ id, properties, geometry }) => {
    if (!id || !Number.isFinite(properties?.mag) || !Number.isFinite(Date.parse(properties.time))
      || !Number.isFinite(geometry?.coordinates?.[0]) || !Number.isFinite(geometry.coordinates[1])) throw new Error("Invalid EMSC event");
    return { id, geometry, properties: { ...properties, place: properties.flynn_region } };
  });
  return earthquakeZones({ features }).map((z) => ({ ...z, id: z.id.replace(/^quake_/, "emsc_") }));
}

/** Agencies assign different IDs and slightly different origins to the same quake. */
export function mergeQuakes(zones, now = Date.now()) {
  const primary = zones.filter((z) => z.id.startsWith("quake_") && (!z.activeUntil || Date.parse(z.activeUntil) > now));
  const point = (z) => ({ lon: z.center[0], lat: z.center[1] });
  return zones.filter((z) => !z.id.startsWith("emsc_") || !primary.some((p) =>
    Math.abs(Date.parse(p.detectedAt) - Date.parse(z.detectedAt)) <= 30000 && haversineKm(point(p), point(z)) <= 50));
}
