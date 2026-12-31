import { PORTWATCH_ROOT, queryPortWatch } from "./portwatch.mjs";
import { fetchJson } from "../lib/http.mjs";

export const DAY = 86_400_000;
const day = (ms) => new Date(ms).toISOString().slice(0, 10);
const mean = (values) => values.reduce((total, n) => total + n, 0) / values.length;
const median = (values) => {
  const sorted = values.toSorted((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
};

// Match by weekday in the last eight weeks and in a nine-week window a year ago.
// An alert must clear BOTH references, not just a low point in one of them.
export function flowStats(rows, metric) {
  const counts = new Map();
  for (const row of rows) {
    if (!Number.isFinite(Date.parse(row.date)) || counts.has(row.date)) throw new Error("Invalid or duplicate traffic day");
    if (Number.isFinite(row[metric]) && row[metric] >= 0) counts.set(row.date, row[metric]);
  }
  const asOf = rows[0]?.date;
  const end = Date.parse(asOf);
  const get = (offset) => counts.get(day(end - offset * DAY));
  const days = Array.from({ length: 7 }, (_, i) => i);
  if (!rows.length || days.some((i) => get(i) === undefined)) throw new Error("Incomplete latest traffic week");
  const expected = (first, n) => mean(days.map((i) => {
    const values = Array.from({ length: n }, (_, j) => get(i + 7 * (first + j))).filter(Number.isFinite);
    if (values.length < 6) throw new Error("Insufficient weekday history");
    return median(values);
  }));
  const weekday = expected(1, 8);
  const seasonal = expected(48, 9);
  const recent = mean(days.map(get));
  const direction = (normal) => normal >= 3 && Math.abs(recent - normal) >= Math.max(normal * 0.25, 3 * Math.sqrt(normal / 7))
    ? Math.sign(recent - normal) : 0;
  const trend = direction(weekday) === direction(seasonal) ? direction(weekday) : 0;
  return { asOf, recent: +recent.toFixed(2), weekday: +weekday.toFixed(2), seasonal: +seasonal.toFixed(2), trend };
}

export const PILOT = {
  suez_canal: "Suez Canal", cape_of_good_hope: "Cape of Good Hope", bab_el_mandeb: "Bab el-Mandeb Strait",
  rotterdam: "port1114", antwerp: "port57", hamburg: "port446", shanghai: "port1188", singapore: "port1201", cape_town: "port215",
};

export async function collectFlows(record, check) {
  for (const target of ["zone", "node"]) {
    const service = target === "zone" ? "Daily_Chokepoints_Data" : "Daily_Ports_Data";
    const root = `${PORTWATCH_ROOT}/${service}/FeatureServer/0`;
    const metric = target === "zone" ? "n_container" : "portcalls_container";
    const metadata = await check(`PortWatch ${target} metadata`, () => fetchJson(`${root}?f=json`, { attempts: 1 }));
    const updated = metadata?.editingInfo?.dataLastEditDate;
    const datasetUpdatedAt = Number.isFinite(updated) ? new Date(updated).toISOString() : null;
    for (const [key, id] of Object.entries(PILOT)) {
      if (id.startsWith("port") !== (target === "node")) continue;
      await check(`PortWatch ${key}`, async () => {
        const rows = await queryPortWatch(`${root}/query`, {
          where: `${target === "zone" ? "portname" : "portid"}='${id}'`, outFields: `date,${metric}`,
          orderByFields: "date DESC", resultRecordCount: "500", returnGeometry: "false",
        });
        // Recompute recent weeks so a revised publication leaves an audit trail.
        for (let week = 0; week < 12; week++) {
          const end = day(Date.parse(rows[0].date) - week * 7 * DAY);
          const start = rows.findIndex((row) => row.date === end);
          if (start < 0) throw new Error(`Missing end of traffic week: ${end}`);
          record({ key, target, mode: "sea", metric, source: "IMF PortWatch", datasetUpdatedAt, ...flowStats(rows.slice(start), metric) });
        }
      });
    }
  }
}

export function crossingReadings(ports) {
  if (!Array.isArray(ports) || !ports.length) throw new Error("Missing CBP data");
  const result = [];
  for (const port of ports) {
    const lane = port.commercial_vehicle_lanes?.standard_lanes;
    const neighbour = { "Canadian Border": "Canada", "Mexican Border": "Mexico" }[port.border];
    if (!neighbour || !port.port_number || !lane || !(Number(port.commercial_vehicle_lanes.maximum_lanes) > 0)) continue;
    const measured = /^(no delay|delay)$/i.test(lane.operational_status) && /^\d+$/.test(lane.delay_minutes);
    const closed = /closed/i.test(lane.operational_status) || /closed/i.test(port.port_status);
    result.push({
      source: "CBP", target: "border", key: `${neighbour}|United States`, mode: "truck", metric: "commercial_wait",
      crossing: port.port_number, name: `${port.port_name} / ${port.crossing_name || port.port_number}`,
      localTime: `${port.date} ${port.time}`, update: lane.update_time || null,
      minutes: measured && !closed ? Number(lane.delay_minutes) : null, status: closed ? "lanes closed" : measured ? "measured" : "unknown",
    });
  }
  if (!result.length) throw new Error("No commercial crossing observations");
  return result;
}

export function recordObservation(history, row, collectedAt) {
  const id = [row.source, row.metric, row.key, row.crossing, row.asOf ?? row.localTime ?? row.publishedAt, row.url].join("|");
  const previous = history.get(id);
  const { datasetUpdatedAt, ...facts } = row;
  if (previous && JSON.stringify(previous.facts) === JSON.stringify(facts)) return;
  const record = { facts, collectedAt, datasetUpdatedAt };
  if (previous) record.corrections = [...previous.corrections ?? [], { ...previous, corrections: undefined }];
  history.set(id, record);
}

const portWatch = "https://portwatch.imf.org/";
const alternatives = { suez_canal: "cape_of_good_hope", cape_of_good_hope: "suez_canal", rotterdam: "antwerp", antwerp: "rotterdam" };
export const name = (id) => id.replaceAll("_", " ").replace(/\b\w/g, (c) => c.toUpperCase());
const evidence = (record) => {
  const { facts: f, collectedAt, datasetUpdatedAt } = record;
  const unit = f.target === "zone" ? "container transits" : "container vessel calls";
  return { source: f.source, url: portWatch, at: f.asOf, collectedAt, datasetUpdatedAt,
    detail: `${name(f.key)}: ${f.recent} ${unit}/day; recent weekday baseline ${f.weekday}, seasonal baseline ${f.seasonal}.` };
};

export function pilotSummary(records) {
  return Object.keys(PILOT).map((key) => {
    const readings = records.filter(({ facts: f }) => f.key === key && ["n_container", "portcalls_container"].includes(f.metric))
      .sort((a, b) => b.facts.asOf.localeCompare(a.facts.asOf));
    const weeks = readings.filter((r) => (Date.parse(readings[0].facts.asOf) - Date.parse(r.facts.asOf)) % (7 * DAY) === 0);
    return { key, name: name(key), weeks: weeks.slice(0, 12).map(({ facts: f, collectedAt, datasetUpdatedAt }) =>
      ({ asOf: f.asOf, recent: f.recent, weekday: f.weekday, seasonal: f.seasonal, collectedAt, datasetUpdatedAt })) };
  });
}

/** Corroborate only when a traffic week overlaps the notice. A lagged reading
 * from before an announcement cannot confirm or contradict it. */
export function contextualise(notices, records, now) {
  return notices.map((warning) => {
    const flow = records.filter(({ facts: f }) => f.key === warning.key && f.mode === warning.mode &&
      ["n_container", "portcalls_container"].includes(f.metric) && now - Date.parse(f.asOf) <= 21 * DAY)
      .sort((a, b) => b.facts.asOf.localeCompare(a.facts.asOf))[0];
    if (!flow) return warning;
    const periodEnd = Date.parse(flow.facts.asOf) + DAY;
    const overlaps = Math.max(Date.parse(warning.at), Date.parse(warning.effective) || 0) < periodEnd &&
      Date.parse(warning.until) > periodEnd - 7 * DAY;
    const context = !overlaps ? "The traffic week does not overlap the notice; it cannot corroborate it."
      : flow.facts.trend < 0 ? "Container traffic was also unusually low that week. The cause is unknown."
        : "No exceptional drop in container traffic that week. The impact could be service-specific.";
    return { ...warning, evidence: [...warning.evidence, evidence(flow)], alternative: `${context} ${warning.alternative}` };
  });
}

export function updateEpisodes(previous, warnings, collectedAt) {
  const active = new Set();
  for (const warning of warnings) {
    const key = `${warning.key}:${warning.kind}`;
    active.add(key);
    let episode = previous.find((e) => e.key === key && !e.endedAt);
    if (!episode) {
      episode = { key, id: `${key}:${collectedAt}`, firstSeen: collectedAt, initial: { ...warning } };
      previous.push(episode);
    }
    warning.id = episode.id;
    warning.firstSeen = episode.firstSeen;
  }
  for (const episode of previous) {
    if (!episode.endedAt && !active.has(episode.key)) episode.endedAt = collectedAt;
  }
  return previous.filter((e) => !e.endedAt || Date.parse(collectedAt) - Date.parse(e.endedAt) <= 365 * DAY);
}

export function flowWarnings(records, now) {
  const latest = new Map();
  for (const row of records) {
    const f = row.facts;
    if (!["n_container", "portcalls_container"].includes(f.metric) || now - Date.parse(f.asOf) > 21 * DAY) continue;
    if (!latest.has(f.key) || latest.get(f.key).facts.asOf < f.asOf) latest.set(f.key, row);
  }
  const warnings = [];
  for (const row of latest.values()) {
    const { key, target, mode, trend, metric, asOf } = row.facts;
    if (!trend) continue;
    const other = latest.get(alternatives[key]);
    const diversion = trend < 0 && other?.facts.trend === 1 && other.facts.asOf === asOf && other.facts.metric === metric;
    warnings.push({
      key, target, mode, kind: `flow:${trend}:${diversion ? "diversion" : "volume"}`, at: asOf, until: new Date(Date.parse(asOf) + 21 * DAY).toISOString(),
      label: diversion ? `Possible diversion from ${name(key)} towards ${name(other.facts.key)}` :
        `${name(key)}: unusually ${trend < 0 ? "low" : "high"} container traffic`,
      evidence: [evidence(row), ...(diversion ? [evidence(other)] : [])],
      alternative: "Holiday schedules, changing demand or incomplete AIS reception can also change counts. Direction and individual vessel movements are not established.",
      next: "Check operator notices and the next published week. PortWatch is delayed, not live.",
    });
  }
  return warnings;
}

export function queueWarnings(records, now) {
  const byCrossing = new Map();
  for (const row of records) {
    const { crossing } = row.facts;
    if (!crossing) continue;
    if (!byCrossing.has(crossing)) byCrossing.set(crossing, []);
    byCrossing.get(crossing).push(row);
  }
  const warnings = [];
  for (const rows of byCrossing.values()) {
    const [latest, ...history] = rows.toSorted((a, b) => b.collectedAt.localeCompare(a.collectedAt));
    const { facts: f, collectedAt } = latest;
    if (now - Date.parse(collectedAt) > 8 * 3600000 || f.minutes === null) continue;
    const slot = (iso) => Math.floor(Date.parse(iso) / 21600000) % 28;
    const prior = history.filter((r) => r.facts.minutes !== null && slot(r.collectedAt) === slot(collectedAt)).slice(0, 8);
    if (prior.length < 4) continue;
    const normal = median(prior.map((r) => r.facts.minutes));
    if (f.minutes < Math.max(60, normal + 30, normal * 2)) continue;
    warnings.push({
      key: f.key, mode: f.mode, target: f.target, kind: `queue:${f.crossing}`, at: collectedAt,
      until: new Date(Date.parse(collectedAt) + 8 * 3600000).toISOString(),
      label: `${f.name}: unusual US-bound truck wait (${f.minutes} min)`,
      evidence: [{ source: "CBP", url: "https://bwt.cbp.gov/", at: collectedAt, collectedAt,
        detail: `Standard commercial lanes, ${f.localTime} local. Median for this weekday and six-hour UTC interval: ${normal} min.` }],
      alternative: "One crossing is not the whole border. Demand or staffing may have changed.",
      next: "Check adjacent commercial crossings and the next CBP update.",
    });
  }
  return warnings;
}
