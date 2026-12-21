/**
 * Tropical cyclones everywhere NHC does not cover — the western Pacific, the
 * Indian Ocean and the whole southern hemisphere — from the US Joint Typhoon
 * Warning Center. Keyless.
 *
 * Until this, those oceans hung on GDACS alone, so one GDACS outage blanked
 * every typhoon on the map. Unlike nhc.mjs nothing is extrapolated here: each
 * bulletin states where the centre is forecast to be at 12 to 120 hours.
 */
import { fetchText } from "../lib/http.mjs";
import { round3 } from "../lib/sphere.mjs";
import { TYPES as GDACS_TYPES } from "./gdacs.mjs";
import { radiusFor } from "./nhc.mjs";

const RSS = "https://www.metoc.navy.mil/jtwc/rss/jtwc.rss";
const FORECAST_HOURS = new Set([24, 48, 72]);
const SPREAD_KM_PER_H = 1.6; // the same allowance for track uncertainty as nhc.mjs
const MAX_AGE_HOURS = 24;
const HOUR_MS = 3600_000;

/** `291200Z` carries no month: take the date nearest to now. */
function resolveDtg(dtg, now) {
  const [day, hour, minute] = [dtg.slice(0, 2), dtg.slice(2, 4), dtg.slice(4, 6)].map(Number);
  return [-1, 0, 1]
    .map((shift) => Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + shift, day, hour, minute))
    .filter((ms) => new Date(ms).getUTCDate() === day)
    .sort((a, b) => Math.abs(a - now.getTime()) - Math.abs(b - now.getTime()))[0];
}

const POSITION = String.raw`(\d{6})Z\s*---\s*(?:NEAR\s*)?(\d+(?:\.\d+)?)([NS])\s+(\d+(?:\.\d+)?)([EW])`;
const WIND = String.raw`MAX SUSTAINED WINDS\s*-\s*(\d+)\s*KT`;

/**
 * The feed also carries Tropical Cyclone Formation Alerts: a disturbance that
 * may become a cyclone, with no warning number, position block or forecast.
 * One of those is not a storm and not a fault. Only the subject line decides,
 * since a real warning's remarks can mention an earlier alert.
 */
export const isFormationAlert = (text) => /SUBJ\/[^/]*FORMATION\s+ALERT/i.test(text);

/** One bulletin: the storm's name, where it is, and where it is forecast to be. */
export function parseJtwcWarning(text, now) {
  const name = /SUBJ\/(.+?)\s+WARNING NR/i.exec(text)?.[1].trim();
  const points = [];
  const add = (leadH, match) => {
    if (!match) return;
    const [, dtg, lat, ns, lon, ew, wind] = match;
    points.push({
      leadH,
      at: resolveDtg(dtg, now),
      lat: Number(lat) * (ns === "S" ? -1 : 1),
      lon: Number(lon) * (ew === "W" ? -1 : 1),
      windKt: Number(wind),
    });
  };
  add(0, new RegExp(String.raw`WARNING POSITION:\s*${POSITION}[\s\S]*?${WIND}`).exec(text));
  for (const block of text.split(/(?=\b\d+ HRS, VALID AT:)/).slice(1)) {
    add(Number(/^(\d+)/.exec(block)[1]), new RegExp(String.raw`VALID AT:\s*${POSITION}[\s\S]*?${WIND}`).exec(block));
  }
  if (!name || points[0]?.leadH !== 0) throw new Error("Unreadable JTWC warning");
  return { name, points };
}

const titleCase = (name) => name.toLowerCase().replace(/(^|[\s(-])([a-z])/g, (_, before, c) => before + c.toUpperCase()).replace(/\b(\d+)([a-z])\b/g, (_, n, c) => n + c.toUpperCase());

export async function fetchJtwcZones(now = new Date()) {
  const rss = await fetchText(RSS);
  if (!/JTWC/.test(rss)) throw new Error("Invalid JTWC feed");
  // ep/cp storms are NHC's and arrive through nhc.mjs.
  const ids = [...new Set([...rss.matchAll(/products\/((?:wp|io|sh)\d{4})web\.txt/gi)].map(([, id]) => id.toLowerCase()))];

  // Each bulletin stands alone: one that cannot be fetched or read must not take the other storms with it.
  const failures = [];
  const bulletins = await Promise.all(
    ids.map(async (id) => {
      try {
        const text = await fetchText(`https://www.metoc.navy.mil/jtwc/products/${id}web.txt`);
        return isFormationAlert(text) ? null : { id, ...parseJtwcWarning(text, now) };
      } catch (error) {
        failures.push({ prefix: `jtwc_${id}_`, error: `${id}: ${error?.message ?? error}` });
        return null;
      }
    }),
  );
  const storms = bulletins.filter((storm) => storm !== null);
  if (failures.length > 0 && storms.length === 0) throw new Error(failures.map((f) => f.error).join("; "));

  const zones = storms.flatMap(({ id, name, points }) => {
    if (now.getTime() - points[0].at > MAX_AGE_HOURS * HOUR_MS) return []; // a final warning left on the server
    const steps = points.filter((p) => p.leadH === 0 || FORECAST_HOURS.has(p.leadH));
    return steps.map((p, i) => ({
      id: `jtwc_${id}_${p.leadH}h`,
      label: `${titleCase(name)} (${p.windKt} kt)${p.leadH > 0 ? ` — forecast +${p.leadH}h` : ""}`,
      security: 20,
      access: "hazard",
      surchargeEurPerKm: GDACS_TYPES.TC.surchargeEurPerKm,
      tollEur: 0,
      hazardKind: "cyclone",
      modes: ["sea"],
      detectedAt: new Date(points[0].at).toISOString(),
      activeFrom: new Date(p.at).toISOString(),
      activeUntil: new Date(steps[i + 1]?.at ?? p.at + 24 * HOUR_MS).toISOString(),
      // The last step ends because the forecast does, not because the storm does.
      ...(steps[i + 1] ? { endsByForecast: true } : {}),
      ...(p.leadH > 0 ? { forecast: true } : {}),
      center: [round3(p.lon), round3(p.lat)],
      radiusKm: Math.round(radiusFor(p.windKt) + p.leadH * SPREAD_KM_PER_H),
    }));
  });
  return { zones, failures };
}

/** GDACS reports the same storms a second time, and a leg pays for every zone it crosses. The forecasting centre's own position wins. */
export function dropDuplicateCyclones(zones, distanceKm) {
  const tracked = zones.filter((z) => z.hazardKind === "cyclone" && /^(storm|jtwc)_/.test(z.id) && !z.forecast);
  const near = (a, b) => distanceKm({ lon: a.center[0], lat: a.center[1] }, { lon: b.center[0], lat: b.center[1] }) < 500;
  return zones.filter((z) => !(z.id.startsWith("gdacs_tc_") && tracked.some((t) => near(z, t))));
}
