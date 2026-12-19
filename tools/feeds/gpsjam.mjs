/**
 * GNSS (GPS) interference from gpsjam.org, keyless.
 *
 * GPSJam publishes a daily map built from ADS-B: aircraft report their own
 * navigation accuracy, and a hexagon where a large share of them report it
 * degraded is being jammed or spoofed. The Baltic, the Black Sea, the eastern
 * Mediterranean and the Gulf light up most days.
 *
 * Scoped to `sea` only. Airliners fly through jamming routinely on inertial
 * backup and do not reroute for it, so charging air legs would be inventing a
 * detour nobody takes. Ships lean on GNSS for collision avoidance and pilotage,
 * and spoofing has put vessels aground, so for them it is a real if modest risk
 * — a small surcharge and a lower security score, never a block.
 *
 * Sanity checks: the day used must be recent, not one GPSJam itself marks
 * suspect, and contain aircraft at all. A day with tens of thousands of
 * observed hexagons and no interference anywhere would be news, but it is
 * possible in principle, so zero *jammed* hexes is allowed; zero *observed*
 * hexes is not.
 */
import { cellToLatLng } from "h3-js";

import { fetchText } from "../lib/http.mjs";
import { round3 } from "../lib/sphere.mjs";
import { clusterPoints, clusterSpreadKm } from "../lib/cluster.mjs";

const BASE = "https://gpsjam.org/data";
const MAX_AGE_DAYS = 4;
const MIN_AIRCRAFT = 3; // fewer than this in a hex is too thin to call
const BAD_SHARE = 0.1; // GPSJam's own "high interference" threshold
// H3 resolution-4 cells are ~45 km across, but jammed cells come patchy — a
// tighter link split one Baltic or Black Sea jamming area into a dozen zones.
const CLUSTER_LINK_KM = 200;
const MIN_CLUSTER_HEXES = 4;
const BUFFER_KM = 30;
const RADIUS_RANGE_KM = [50, 450];
const SURCHARGE_EUR_PER_KM = 0.017; // on the order of the piracy zones in zones.json

function parseCsv(text) {
  const lines = text.trim().split("\n");
  const header = lines[0].split(",").map((h) => h.trim());
  return { header, rows: lines.slice(1).map((line) => line.split(",").map((c) => c.trim())) };
}

/** Latest day in the manifest that GPSJam has not flagged as suspect. */
async function latestDay() {
  const { header, rows } = parseCsv(await fetchText(`${BASE}/manifest.csv`));
  const dateIdx = header.indexOf("date");
  const suspectIdx = header.indexOf("suspect");
  if (dateIdx < 0 || suspectIdx < 0) throw new Error("Invalid GPSJam manifest");
  const day = rows.filter((r) => r[suspectIdx] !== "true").map((r) => r[dateIdx]).sort().at(-1);
  if (!day) throw new Error("GPSJam manifest lists no usable days");
  const ageDays = (Date.now() - Date.parse(`${day}T00:00:00Z`)) / 86_400_000;
  if (!(ageDays <= MAX_AGE_DAYS)) throw new Error(`GPSJam's latest usable day is ${day}, ${Math.floor(ageDays)} days old`);
  return day;
}

export async function fetchGnssZones() {
  const day = await latestDay();
  const { header, rows } = parseCsv(await fetchText(`${BASE}/${day}-h3_4.csv`));
  const hexIdx = header.indexOf("hex");
  const goodIdx = header.indexOf("count_good_aircraft");
  const badIdx = header.indexOf("count_bad_aircraft");
  if ([hexIdx, goodIdx, badIdx].some((i) => i < 0)) throw new Error("Invalid GPSJam day file");
  if (rows.length === 0) throw new Error(`GPSJam ${day} has no observed hexagons; treating as a feed outage.`);

  const jammed = [];
  for (const row of rows) {
    const good = Number(row[goodIdx]);
    const bad = Number(row[badIdx]);
    const total = good + bad;
    if (!(total >= MIN_AIRCRAFT) || bad / total <= BAD_SHARE) continue;
    const [lat, lon] = cellToLatLng(row[hexIdx]);
    jammed.push({ lat, lon });
  }

  const clusters = clusterPoints(jammed, CLUSTER_LINK_KM).filter((c) => c.points.length >= MIN_CLUSTER_HEXES);
  const detectedAt = new Date(`${day}T12:00:00Z`).toISOString();
  return clusters.map((cluster, i) => {
    const radiusKm = Math.min(RADIUS_RANGE_KM[1], Math.max(RADIUS_RANGE_KM[0], clusterSpreadKm(cluster) + BUFFER_KM));
    return {
      id: `gnss_${cluster.centroid.lat.toFixed(1)}_${cluster.centroid.lon.toFixed(1)}_${i}`,
      label: `GPS interference (${cluster.points.length} hexes, ${day}) near ${cluster.centroid.lat.toFixed(1)}, ${cluster.centroid.lon.toFixed(1)}`,
      security: 60,
      access: "hazard",
      surchargeEurPerKm: SURCHARGE_EUR_PER_KM,
      tollEur: 0,
      hazardKind: "gnss",
      modes: ["sea"],
      detectedAt,
      center: [round3(cluster.centroid.lon), round3(cluster.centroid.lat)],
      radiusKm: Math.round(radiusKm),
    };
  });
}
