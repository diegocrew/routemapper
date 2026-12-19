/**
 * Volcanic ash in the air, from the international SIGMETs that NOAA's Aviation
 * Weather Center republishes as JSON. Keyless.
 *
 * Every VA SIGMET is drafted from a Volcanic Ash Advisory Centre's advisory,
 * so this is the VAACs' output already reduced to one format with coordinates,
 * rather than nine centres' text bulletins. GDACS covers the eruption on the
 * ground; this covers the cloud, which drifts hundreds of km from the vent and
 * is what actually closes airspace.
 *
 * Ash is scoped to `air` only, and is a surcharge rather than a block: aircraft
 * route around a cloud, they do not stop flying. The SIGMET polygon is reduced
 * to a circle like every other hazard here.
 *
 * Sanity check: the endpoint carries every hazard type (thunderstorms,
 * turbulence, icing...), and somewhere on Earth there is always at least one.
 * An empty list is therefore treated as a broken feed, not a calm planet.
 */
import { fetchJson } from "../lib/http.mjs";
import { haversineKm, round3 } from "../lib/sphere.mjs";

const FEED = "https://aviationweather.gov/api/data/isigmet?format=json";
const BUFFER_KM = 30;
const RADIUS_RANGE_KM = [30, 400];
const SURCHARGE_EUR_PER_KM = 5.2; // ~13x the air rate per km: route round it whenever there is a way
// VA SIGMETs run six hours and are reissued for as long as the cloud persists,
// and this pipeline also looks every six hours — without the grace period a
// cloud would drop off the map in the gap between a SIGMET expiring and the
// next run picking up its replacement.
const REISSUE_GRACE_MS = 6 * 3600 * 1000;

export async function fetchAshZones() {
  const sigmets = await fetchJson(FEED);
  if (!Array.isArray(sigmets)) throw new Error("Invalid AWC SIGMET response");
  if (sigmets.length === 0) throw new Error("AWC returned no SIGMETs of any kind worldwide; treating as a feed outage.");

  // One cloud often arrives as several records — the observed area and its
  // forecast position ("4" and "4f"), or a later SIGMET in the same series —
  // so they are merged per issuing office, FIR and volcano into one zone.
  const groups = new Map();
  for (const sigmet of sigmets) {
    if (sigmet.hazard !== "VA") continue;
    const points = (sigmet.coords ?? []).filter((p) => Number.isFinite(p?.lat) && Number.isFinite(p?.lon));
    if (points.length === 0) continue;
    // A closed ring repeats its first vertex; counting it twice would pull the centre toward it.
    const ring = points.length > 1 && points[0].lat === points.at(-1).lat && points[0].lon === points.at(-1).lon
      ? points.slice(0, -1) : points;
    const volcano = String(sigmet.qualifier ?? "").replace(/^(CLD\s+)?ERUPTION\s+|^CLD\s+/i, "").trim();
    const key = `${sigmet.icaoId}|${sigmet.firId}|${volcano}`;
    const group = groups.get(key);
    if (group) {
      group.ring.push(...ring);
      group.validTo = Math.max(group.validTo, Number(sigmet.validTimeTo) || 0);
      group.top = Math.max(group.top, sigmet.top ?? 0);
    } else {
      groups.set(key, {
        sigmet, volcano, ring: [...ring], validTo: Number(sigmet.validTimeTo) || 0, top: sigmet.top ?? 0,
      });
    }
  }

  const zones = [];
  for (const { sigmet, volcano, ring, validTo, top } of groups.values()) {
    const center = {
      lat: ring.reduce((s, p) => s + p.lat, 0) / ring.length,
      lon: ring.reduce((s, p) => s + p.lon, 0) / ring.length,
    };
    const spreadKm = Math.max(0, ...ring.map((p) => haversineKm(p, center)));
    const radiusKm = Math.min(RADIUS_RANGE_KM[1], Math.max(RADIUS_RANGE_KM[0], spreadKm + BUFFER_KM));
    const validToMs = validTo * 1000;

    zones.push({
      id: `ash_${sigmet.icaoId}_${sigmet.firId}_${volcano}`.toLowerCase().replace(/\s+/g, "_").replace(/[^a-z0-9_]/g, ""),
      label: `Volcanic ash${volcano ? ` — ${volcano}` : ""} (${sigmet.firName ?? sigmet.firId}, up to ${((top * 0.3048) / 1000).toFixed(1)} km)`,
      security: 25,
      access: "hazard",
      surchargeEurPerKm: SURCHARGE_EUR_PER_KM,
      tollEur: 0,
      hazardKind: "ash",
      modes: ["air"],
      detectedAt: new Date(sigmet.receiptTime ?? Date.now()).toISOString(),
      ...(validToMs > 0 ? { activeUntil: new Date(validToMs + REISSUE_GRACE_MS).toISOString() } : {}),
      center: [round3(center.lon), round3(center.lat)],
      radiusKm: Math.round(radiusKm),
    });
  }
  return zones;
}
