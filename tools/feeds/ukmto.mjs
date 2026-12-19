/**
 * Attacks on and boardings of merchant ships, from UK Maritime Trade Operations.
 *
 * UKMTO's own site refuses automated clients. The Strait of Hormuz Ship Monitor
 * (hormuz.data-tracking.net) republishes the reports through a documented,
 * keyless API: the reports are Crown copyright under the Open Government
 * Licence v3.0, and attribution is required.
 *
 * Reports bunch tightly — a dozen in one strait in a fortnight — and a leg pays
 * every zone it crosses, so they are clustered first. Twelve reports become one
 * dangerous area, not twelve stacked surcharges.
 */
import { clusterPoints, clusterSpreadKm } from "../lib/cluster.mjs";
import { fetchJson } from "../lib/http.mjs";
import { round3 } from "../lib/sphere.mjs";

const FEED = "https://hormuz.data-tracking.net/api/incidents";
/** "Suspicious Activity" and "Advisory" are left out: a drone sighting is not a reason to reroute. */
const HOSTILE = new Set(["Attack", "Hijack", "Illegal Boarding", "Attempted Boarding"]);
const WINDOW_DAYS = 30;
/** The table is rebuilt continuously; one this old is a stopped feed, not a quiet sea. */
const MAX_TABLE_AGE_DAYS = 3;
/** Red Sea, Gulf and western Indian Ocean. A position outside is a typo — one Gulf report reads 005E for 050E and lands in the Sahara. */
const AREA = { minLat: -15, maxLat: 32, minLon: 30, maxLon: 80 };
const LINK_KM = 100;
const RADIUS_RANGE_KM = [40, 150];
const SURCHARGE_EUR_PER_KM = 0.87;
const DAY_S = 86_400;

/** Rows are positional, and columns listed in `t.k` hold indexes into the shared string table `s`. */
export function decodeIncidents(body) {
  const { c: columns, k: interned, r: rows } = body?.t ?? {};
  if (!Array.isArray(columns) || !Array.isArray(rows) || !Array.isArray(body.s)) throw new Error("Invalid UKMTO table");
  const viaStrings = new Set(interned);
  return rows.map((row) =>
    Object.fromEntries(columns.map((name, i) => [name, viaStrings.has(i) ? body.s[row[i]] : row[i]])),
  );
}

export async function fetchShipAttackZones(now = new Date()) {
  const body = await fetchJson(FEED);
  const incidents = decodeIncidents(body);
  if (incidents.length === 0) throw new Error("UKMTO table has no incidents at all");
  const nowS = now.getTime() / 1000;
  if (!(nowS - body.built < MAX_TABLE_AGE_DAYS * DAY_S)) throw new Error("UKMTO table is out of date");

  const recent = incidents.filter(
    (i) =>
      HOSTILE.has(i.type) &&
      nowS - i.ts < WINDOW_DAYS * DAY_S &&
      i.lat >= AREA.minLat && i.lat <= AREA.maxLat &&
      i.lon >= AREA.minLon && i.lon <= AREA.maxLon,
  );

  return clusterPoints(recent, LINK_KM).map((cluster) => {
    const newest = cluster.points.reduce((a, b) => (b.ts > a.ts ? b : a));
    const count = cluster.points.length;
    const day = new Date(newest.ts * 1000).toISOString().slice(0, 10);
    return {
      id: String(newest.id).toLowerCase().replace(/[^a-z0-9]+/g, "_"),
      label:
        `${newest.place ?? "Open sea"}: ${count} ship attack or boarding report${count === 1 ? "" : "s"} ` +
        `in ${WINDOW_DAYS} days, latest ${day} (UKMTO)`,
      security: 12,
      access: "hazard",
      surchargeEurPerKm: SURCHARGE_EUR_PER_KM,
      tollEur: 0,
      hazardKind: "shipattack",
      modes: ["sea"],
      detectedAt: new Date(newest.ts * 1000).toISOString(),
      activeUntil: new Date((newest.ts + WINDOW_DAYS * DAY_S) * 1000).toISOString(),
      center: [round3(cluster.centroid.lon), round3(cluster.centroid.lat)],
      radiusKm: Math.round(Math.min(RADIUS_RANGE_KM[1], Math.max(RADIUS_RANGE_KM[0], clusterSpreadKm(cluster) + 25))),
    };
  });
}
