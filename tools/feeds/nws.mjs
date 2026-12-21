/**
 * Severe weather warnings from the US National Weather Service, keyless.
 *
 * Only warnings that stop or endanger freight are kept: blizzards, ice storms,
 * damaging wind and tornadoes for road and rail; flood warnings as floods; and
 * storm-force marine warnings for ships. Watches, advisories and "Moderate"
 * severities are routine and dropped.
 *
 * Geometry: storm-based warnings carry their own polygon, but most winter and
 * wind warnings are issued against NWS forecast zones and arrive with
 * `geometry: null`. Those zones' outlines are fetched (once each per run, and
 * capped) so a blizzard across the Plains is not silently skipped. Either way
 * the outline is reduced to a circle like every other hazard here.
 *
 * Coverage is the US only; MeteoAlarm would be the European equivalent, but it
 * identifies areas by code with no geometry in the feed.
 */
import { fetchJson } from "../lib/http.mjs";
import { haversineKm, round3 } from "../lib/sphere.mjs";

const FEED = "https://api.weather.gov/alerts/active?status=actual&severity=Extreme,Severe";
const MAX_ZONE_FETCHES = 250;
const ZONE_FETCH_CONCURRENCY = 6;
const BUFFER_KM = 10;
const RADIUS_RANGE_KM = [15, 300];

const LAND = { kind: "weather", modes: ["truck", "rail"], surchargeEurPerKm: 1.7, security: 35 };
const FLOOD = { kind: "flood", modes: ["truck", "rail"], surchargeEurPerKm: 2.6, security: 30 };
const MARINE = { kind: "weather", modes: ["sea"], surchargeEurPerKm: 0.44, security: 35 };

export const EVENTS = {
  "Blizzard Warning": LAND,
  "Ice Storm Warning": LAND,
  "Winter Storm Warning": LAND,
  "High Wind Warning": LAND,
  "Extreme Wind Warning": LAND,
  "Tornado Warning": LAND,
  "Dust Storm Warning": LAND,
  "Hurricane Warning": LAND,
  "Tropical Storm Warning": LAND,
  "Storm Surge Warning": LAND,
  "Flood Warning": FLOOD,
  "Flash Flood Warning": FLOOD,
  "Flash Flood Emergency": FLOOD,
  "Storm Warning": MARINE,
  "Hurricane Force Wind Warning": MARINE,
};

/** Every [lon, lat] pair in a Polygon or MultiPolygon. */
function vertices(geometry) {
  if (!geometry) return [];
  const rings = geometry.type === "Polygon" ? geometry.coordinates
    : geometry.type === "MultiPolygon" ? geometry.coordinates.flat() : [];
  return rings.flat().filter((p) => Number.isFinite(p?.[0]) && Number.isFinite(p?.[1]));
}

function circleFrom(points) {
  if (points.length === 0) return null;
  // Bounding-box centre rather than vertex mean: zone outlines follow coastlines
  // and rivers, so their vertices bunch up wherever the border is wiggly.
  const lons = points.map(([lon]) => lon);
  const lats = points.map(([, lat]) => lat);
  const center = { lon: (Math.min(...lons) + Math.max(...lons)) / 2, lat: (Math.min(...lats) + Math.max(...lats)) / 2 };
  const spreadKm = Math.max(0, ...points.map(([lon, lat]) => haversineKm({ lon, lat }, center)));
  return { center, radiusKm: Math.min(RADIUS_RANGE_KM[1], Math.max(RADIUS_RANGE_KM[0], spreadKm + BUFFER_KM)) };
}

/** Fetches each referenced forecast-zone outline once, a few at a time. */
async function fetchZoneOutlines(urls) {
  const outlines = new Map();
  const queue = [...urls].slice(0, MAX_ZONE_FETCHES);
  const worker = async () => {
    while (queue.length) {
      const url = queue.shift();
      try {
        outlines.set(url, vertices((await fetchJson(url, { attempts: 1, timeoutMs: 15000 }))?.geometry));
      } catch {
        outlines.set(url, []); // one missing outline costs one alert, not the feed
      }
    }
  };
  await Promise.all(Array.from({ length: ZONE_FETCH_CONCURRENCY }, worker));
  return outlines;
}

export async function fetchWeatherZones() {
  const geojson = await fetchJson(FEED, { headers: { Accept: "application/geo+json" } });
  if (!Array.isArray(geojson?.features)) throw new Error("Invalid NWS response");

  const relevant = geojson.features.filter((f) => EVENTS[f.properties?.event]);
  const missing = new Set();
  for (const f of relevant) {
    if (vertices(f.geometry).length === 0) for (const url of f.properties.affectedZones ?? []) missing.add(url);
  }
  const outlines = missing.size ? await fetchZoneOutlines(missing) : new Map();

  const zones = [];
  const seen = new Set();
  for (const feature of relevant) {
    const props = feature.properties;
    const spec = EVENTS[props.event];
    const id = `nws_${String(props.id ?? feature.id).split(".").slice(-3).join("_")}`.toLowerCase().replace(/[^a-z0-9_]/g, "");
    if (seen.has(id)) continue;
    seen.add(id);
    let points = vertices(feature.geometry);
    if (points.length === 0) points = (props.affectedZones ?? []).flatMap((url) => outlines.get(url) ?? []);
    const circle = circleFrom(points);
    if (!circle) continue;

    const until = Date.parse(props.ends ?? props.expires ?? "");
    zones.push({
      id,
      label: `${props.event} — ${String(props.areaDesc ?? "").split(";").slice(0, 3).join(";")}`.slice(0, 160),
      security: spec.security,
      access: "hazard",
      surchargeEurPerKm: spec.surchargeEurPerKm,
      tollEur: 0,
      hazardKind: spec.kind,
      modes: spec.modes,
      detectedAt: new Date(props.sent ?? props.effective ?? Date.now()).toISOString(),
      ...(Number.isFinite(until) ? { activeUntil: new Date(until).toISOString() } : {}),
      // `expires` is when the message lapses and is usually reissued; only `ends` is about the weather.
      ...(Number.isFinite(Date.parse(props.ends ?? "")) ? { endsByForecast: true } : {}),
      center: [round3(circle.center.lon), round3(circle.center.lat)],
      radiusKm: Math.round(circle.radiusKm),
    });
  }
  return zones;
}
