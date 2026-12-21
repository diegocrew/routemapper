/**
 * Wildfire hotspots from NASA FIRMS (VIIRS on NOAA-20/NOAA-21).
 *
 * Needs FIRMS_API_KEY (a free MAP_KEY). Confirmed against the live API: unlike
 * some NASA APIs, FIRMS's Area endpoint has no working keyless/demo tier, it
 * just 400s without a real key. A missing key reports an unavailable source;
 * the orchestrator applies bounded retention without failing other sources.
 *
 * The satellite is a fallback chain, not a constant. Suomi-NPP was the only
 * source here until early Nov 2026, when its NRT stream went dark: FIRMS kept
 * answering 200 with a header-only CSV, which parsed to zero fires and reported
 * "ok" for a month. A whole-planet, multi-day window with no detections is not
 * a quiet week, it is a dead instrument, so an empty answer moves on to the
 * next satellite, as does a failed request or an unreadable one, and no usable
 * answer from any of them is an error naming what went wrong with each.
 *
 * Wildfires are scoped to `truck` and `rail`: aircraft overfly them, ships are
 * unaffected, and the forest a fire is burning through has no road or track
 * open in it. Without that scoping a fire inland was surcharging sea legs
 * passing tens of km offshore.
 */
import { fetchText } from "../lib/http.mjs";
import { round3 } from "../lib/sphere.mjs";
import { clusterPoints, clusterSpreadKm } from "../lib/cluster.mjs";

// Tried in order; the first with any detections wins. Both are VIIRS 375 m
// with the same CSV columns, so clustering thresholds carry over. Suomi-NPP is
// deliberately absent: FIRMS retired it (Nov 2026 notice, "Suomi NPP VIIRS is
// no longer available"), and Terra MODIS stopped on 2026-12-01, leaving
// NOAA-20/21 as the supported NRT fire sources.
const SOURCES = ["VIIRS_NOAA21_NRT", "VIIRS_NOAA20_NRT"];
const DAY_RANGE = 4;
const MIN_CONFIDENCE = 50; // 0-100 scale; VIIRS "l/n/h" is mapped onto this below
// A global VIIRS window is hundreds of thousands of detections. Linking and
// minimum-size thresholds are set so fire-season smears collapse into a few
// thousand zones rather than tens of thousands of near-duplicates.
const CLUSTER_LINK_KM = 30; // detections within this of a cluster's centroid join it
const MIN_CLUSTER_POINTS = 8; // smaller clusters are treated as noise
const BUFFER_KM = 10; // added on top of the cluster's own spread
const RADIUS_RANGE_KM = [15, 75]; // clamp so one hotspot isn't a pinprick and a big fire isn't a continent
const SURCHARGE_EUR_PER_KM = 1.7;
const MODES = ["truck", "rail"];

/** FIRMS confidence is "l"/"n"/"h" for VIIRS, 0-100 for MODIS; normalize to 0-100. */
function normalizeConfidence(raw) {
  if (raw === "l") return 30;
  if (raw === "n") return 60;
  if (raw === "h") return 90;
  const num = Number(raw);
  return Number.isFinite(num) ? num : 0;
}

function parseCsv(csv) {
  const lines = csv.trim().split("\n");
  const header = lines[0].split(",").map((h) => h.trim());
  const latIdx = header.indexOf("latitude");
  const lonIdx = header.indexOf("longitude");
  const confIdx = header.indexOf("confidence");
  const frpIdx = header.indexOf("frp");
  if ([latIdx, lonIdx, confIdx].some((index) => index < 0)) throw new Error("Invalid FIRMS response");

  const points = [];
  let rows = 0;
  for (const line of lines.slice(1)) {
    const cols = line.split(",");
    const lat = Number(cols[latIdx]);
    const lon = Number(cols[lonIdx]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    rows++;
    if (normalizeConfidence(cols[confIdx]?.trim()) < MIN_CONFIDENCE) continue;
    points.push({ lat, lon, frp: Number(cols[frpIdx]) || 0 });
  }
  return { points, rows };
}

/** Detections from the first satellite in SOURCES whose global window has any. */
async function fetchDetections(mapKey) {
  const failures = [];
  for (const source of SOURCES) {
    try {
      const { points, rows } = parseCsv(
        await fetchText(`https://firms.modaps.eosdis.nasa.gov/api/area/csv/${mapKey}/${source}/world/${DAY_RANGE}`),
      );
      if (rows > 0) return points;
      failures.push(`${source}: no detections worldwide`);
    } catch (error) {
      // Short, so that the second satellite's reason still fits in feedStatus.json.
      failures.push(`${source}: ${String(error?.message ?? error).slice(0, 80)}`);
    }
  }
  throw new Error(`FIRMS outage — ${failures.join("; ")}`);
}

export async function fetchWildfireZones() {
  const mapKey = process.env.FIRMS_API_KEY;
  if (!mapKey) {
    throw new Error("FIRMS_API_KEY not set; wildfire feed unavailable.");
  }

  const clusters = clusterPoints(await fetchDetections(mapKey), CLUSTER_LINK_KM).filter((c) => c.points.length >= MIN_CLUSTER_POINTS);
  const now = new Date().toISOString();

  return clusters.map((cluster, i) => {
    const spreadKm = clusterSpreadKm(cluster);
    const radiusKm = Math.min(RADIUS_RANGE_KM[1], Math.max(RADIUS_RANGE_KM[0], spreadKm + BUFFER_KM));
    return {
      id: `fire_${cluster.centroid.lat.toFixed(2)}_${cluster.centroid.lon.toFixed(2)}_${i}`,
      label: `Active wildfire (${cluster.points.length} detections) near ${cluster.centroid.lat.toFixed(1)}, ${cluster.centroid.lon.toFixed(1)}`,
      security: 20,
      access: "hazard",
      surchargeEurPerKm: SURCHARGE_EUR_PER_KM,
      tollEur: 0,
      hazardKind: "wildfire",
      modes: MODES,
      detectedAt: now,
      center: [round3(cluster.centroid.lon), round3(cluster.centroid.lat)],
      radiusKm: Math.round(radiusKm),
    };
  });
}
