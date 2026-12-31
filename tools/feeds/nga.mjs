/**
 * NAVAREA broadcast navigational warnings from NGA, keyless — what mariners
 * are actually told to avoid.
 *
 * Most are routine (drilling-rig positions, buoy outages); only the ones that
 * close or endanger water are useful here. Positions come out of the free-text
 * message, so a warning listing points spread across an ocean is dropped
 * rather than turned into one implausible circle.
 */
import { fetchJson } from "../lib/http.mjs";
import { haversineKm, round3, meanLon } from "../lib/sphere.mjs";

const FEED = "https://msi.nga.mil/api/publications/broadcast-warn?output=json&status=A";
export const HAZARD_TERMS =
  /\b(firing|gunnery|missile|rocket|live fire|ordnance|unexploded|mine|minefield|piracy|pirate|naval exercise|military exercise|dangerous|prohibited|closed area|hazardous operations|exclusion zone|adrift|drifting hazard|wreck|underwater operations|wide berth|seismic survey|pipe operations)\b/i;
const RADIUS_RANGE_KM = [25, 300];
/** A warning listing positions spread wider than this is a list of unrelated points, not one area. */
const MAX_SPREAD_KM = 600;
const SURCHARGE_EUR_PER_KM = 2.6;

const DTG_MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];

/** NGA stamps warnings with a military date-time group: `081653Z MAY 2024`. */
function parseDtg(value) {
  const match = /^(\d{2})(\d{2})(\d{2})Z\s+([A-Z]{3})\s+(\d{4})$/i.exec(String(value ?? "").trim());
  if (!match) return null;
  const month = DTG_MONTHS.indexOf(match[4].toUpperCase());
  if (month < 0) return null;
  return new Date(Date.UTC(Number(match[5]), month, Number(match[1]), Number(match[2]), Number(match[3])));
}

/** NAVAREA text carries positions as `19-23.0N 092-03.1W` (degrees-minutes). */
export function parsePositions(text) {
  const points = [];
  const pattern = /\b(\d{1,2})[-–° ](\d{1,2}(?:\.\d+)?)\s*([NS])[\s,–-]+(\d{1,3})[-–° ](\d{1,2}(?:\.\d+)?)\s*([EW])\b/gi;
  for (const match of text.replace(/(\d),(?=\d)/g, "$1.").matchAll(pattern)) {
    if (Number(match[2]) >= 60 || Number(match[5]) >= 60) continue;
    const lat = (Number(match[1]) + Number(match[2]) / 60) * (match[3].toUpperCase() === "S" ? -1 : 1);
    const lon = (Number(match[4]) + Number(match[5]) / 60) * (match[6].toUpperCase() === "W" ? -1 : 1);
    if (Math.abs(lat) <= 90 && Math.abs(lon) <= 180) points.push({ lat, lon });
  }

  return points;
}

export function navigationZone(id, label, detectedAt, points, activeUntil) {
  if (!points.length || points.some(({ lat, lon }) => !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180))) return null;
  const center = {
    lat: points.reduce((s, p) => s + p.lat, 0) / points.length,
    lon: meanLon(points.map((p) => p.lon)),
  };
  const spreadKm = Math.max(...points.map((p) => haversineKm(p, center)));
  if (spreadKm > MAX_SPREAD_KM) return null;
  return {
    id, label, security: 35, access: "hazard", surchargeEurPerKm: SURCHARGE_EUR_PER_KM, tollEur: 0,
    hazardKind: "navwarning", modes: ["sea"], detectedAt, activeUntil,
    center: [round3(center.lon), round3(center.lat)],
    radiusKm: Math.round(Math.min(RADIUS_RANGE_KM[1], Math.max(RADIUS_RANGE_KM[0], spreadKm + 25))),
  };
}

export async function fetchNavWarningZones() {
  const warnings = (await fetchJson(FEED))["broadcast-warn"];
  if (!Array.isArray(warnings)) throw new Error("Invalid NGA response");

  const zones = [];
  for (const warning of warnings) {
    const text = warning.text ?? "";
    if (!HAZARD_TERMS.test(text)) continue;

    const zone = navigationZone(`navwarn_${warning.navArea}_${warning.msgYear}_${warning.msgNumber}`.toLowerCase(),
      `NAVAREA ${warning.navArea} warning — ${text.replace(/\s+/g, " ").trim().slice(0, 90)}`,
      (parseDtg(warning.issueDate) ?? new Date()).toISOString(), parsePositions(text));
    if (zone) zones.push(zone);
  }
  return zones;
}
