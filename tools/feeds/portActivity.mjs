/**
 * How busy each seaport is right now, from IMF PortWatch's daily port calls.
 * Keyless.
 *
 * A port is compared with its own last two years. Well below normal means
 * something is stopping ships (a storm, a strike, a closure); well above means
 * they are arriving faster than usual and will queue. Both lengthen dwell, the
 * first more than the second.
 *
 * Port calls are small numbers, so a threshold on the ratio alone would flag a
 * quiet port every other week. A change also has to exceed what day-to-day
 * chance would produce at that port's volume.
 */
import { haversineKm } from "../lib/sphere.mjs";
import { PORTWATCH_ROOT, queryPortWatch } from "./portwatch.mjs";

const PORTS = `${PORTWATCH_ROOT}/PortWatch_ports_database/FeatureServer/0/query`;
const DAILY = `${PORTWATCH_ROOT}/Daily_Ports_Data/FeatureServer/0/query`;
const DISRUPTIONS = `${PORTWATCH_ROOT}/portwatch_disruptions_database/FeatureServer/0/query`;

const MATCH_KM = 40;
const PAGE = 1000; // the service's own record cap
const RECENT_DAYS = 7;
/** How far back to look for the latest published week; publication runs ~8 days behind. */
const LOOKBACK_DAYS = 21;
const BASELINE_DAYS = 730;
const MIN_BASELINE_CALLS = 3;
const NOISE_SIGMAS = 3;
const QUIET_BELOW = 0.7;
const BUSY_ABOVE = 1.3;
const MAX_QUIET_FACTOR = 2;
const MAX_BUSY_FACTOR = 1.5;
/** A port named in an active disruption event is slowed at least this much. */
const DISRUPTION_FACTOR = 1.25;
const DISRUPTION_RECENT_DAYS = 14;
const DAY_MS = 86_400_000;

const isoDay = (ms) => new Date(ms).toISOString().slice(0, 10);
const idList = (ids) => ids.map((id) => `'${id}'`).join(",");

/** Our seaport nodes against PortWatch's ports: the busiest one nearby, since the nearest is often a minor terminal. */
export function matchPorts(nodes, ports) {
  const matches = new Map();
  for (const node of nodes) {
    const near = ports.filter((p) => haversineKm(node, p) <= MATCH_KM);
    near.sort((a, b) => (b.vessel_count_total ?? 0) - (a.vessel_count_total ?? 0));
    if (near[0]) matches.set(node.id, near[0]);
  }
  return matches;
}

/** Dwell multiplier for a week's calls against the port's own normal; 1 when the change is within noise. */
export function dwellFactor(recent, baseline) {
  if (baseline < MIN_BASELINE_CALLS) return 1;
  if (Math.abs(recent - baseline) < NOISE_SIGMAS * Math.sqrt(baseline / RECENT_DAYS)) return 1;
  const ratio = recent / baseline;
  if (ratio < QUIET_BELOW) return Number(Math.min(MAX_QUIET_FACTOR, 1 / Math.max(ratio, 0.1)).toFixed(2));
  if (ratio > BUSY_ABOVE) return Number(Math.min(MAX_BUSY_FACTOR, 1 + (ratio - 1) / 2).toFixed(2));
  return 1;
}

async function fetchPortList() {
  const ports = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await queryPortWatch(PORTS, {
      where: "1=1",
      outFields: "portid,portname,lat,lon,vessel_count_total",
      orderByFields: "portid",
      returnGeometry: "false",
      resultOffset: String(offset),
      resultRecordCount: String(PAGE),
    });
    ports.push(...page);
    if (page.length < PAGE) return ports;
  }
}

async function fetchDisruptions(nowMs) {
  const events = await queryPortWatch(DISRUPTIONS, {
    where: `todate >= DATE '${isoDay(nowMs - DISRUPTION_RECENT_DAYS * DAY_MS)}'`,
    outFields: "eventname,affectedports",
    returnGeometry: "false",
  });
  const byPort = new Map();
  for (const event of events) {
    for (const id of event.affectedports?.match(/\bport\d+\b/g) ?? []) byPort.set(id, event.eventname);
  }
  return byPort;
}

export async function fetchPortActivity(seaports, now = new Date()) {
  const nowMs = now.getTime();
  const matches = matchPorts(seaports, await fetchPortList());
  const ids = [...new Set([...matches.values()].map((p) => p.portid))];
  if (ids.length === 0) throw new Error("no seaport matched a PortWatch port");

  // Chunked so ids x days stays inside one page.
  const chunk = Math.floor(PAGE / (LOOKBACK_DAYS + 1));
  const chunks = Array.from({ length: Math.ceil(ids.length / chunk) }, (_, i) => ids.slice(i * chunk, (i + 1) * chunk));
  const daily = (
    await Promise.all(
      chunks.map((part) =>
        queryPortWatch(DAILY, {
          where: `date >= DATE '${isoDay(nowMs - LOOKBACK_DAYS * DAY_MS)}' AND portid IN (${idList(part)})`,
          outFields: "portid,date,portcalls",
          resultRecordCount: String(PAGE),
        }),
      ),
    )
  ).flat();
  if (daily.length === 0) throw new Error(`no port calls published in the last ${LOOKBACK_DAYS} days`);

  const asOf = daily.map((r) => r.date).sort().at(-1);
  const recentFrom = isoDay(Date.parse(asOf) - (RECENT_DAYS - 1) * DAY_MS);
  const recentById = new Map();
  for (const row of daily) {
    if (row.date < recentFrom || !Number.isFinite(row.portcalls) || row.portcalls < 0) continue;
    if (!recentById.has(row.portid)) recentById.set(row.portid, new Map());
    recentById.get(row.portid).set(row.date, row.portcalls);
  }

  // In the same chunks: with every port in one query the URL grows past what the server accepts, and it answers 404.
  const baselines = (
    await Promise.all(
      chunks.map((part) =>
        queryPortWatch(DAILY, {
          where:
            `date >= DATE '${isoDay(Date.parse(recentFrom) - BASELINE_DAYS * DAY_MS)}' AND date < DATE '${recentFrom}' ` +
            `AND portid IN (${idList(part)})`,
          groupByFieldsForStatistics: "portid",
          outStatistics: JSON.stringify([
            { statisticType: "avg", onStatisticField: "portcalls", outStatisticFieldName: "mean_calls" },
          ]),
        }),
      ),
    )
  ).flat();
  const baselineById = new Map(baselines.map((r) => [r.portid, r.mean_calls]));

  const disrupted = await fetchDisruptions(nowMs).catch((error) => {
    console.error(`PortWatch disruptions unavailable: ${error.message}`);
    return new Map();
  });

  const ports = [];
  for (const [nodeId, port] of matches) {
    const baseline = baselineById.get(port.portid);
    const week = recentById.get(port.portid);
    if (!Number.isFinite(baseline) || week?.size !== RECENT_DAYS) continue;
    const recent = [...week.values()].reduce((sum, n) => sum + n, 0) / RECENT_DAYS;
    const measured = dwellFactor(recent, baseline);
    const event = disrupted.get(port.portid);
    const factor = event ? Math.max(measured, DISRUPTION_FACTOR) : measured;

    const entry = {
      nodeId,
      portName: port.portname,
      recent: Number(recent.toFixed(1)),
      baseline: Number(baseline.toFixed(1)),
      dwellFactor: factor,
    };
    if (factor > 1) {
      const change = Math.round((recent / baseline - 1) * 100);
      entry.label =
        `${port.portname} port: ${entry.recent} calls/day against ${entry.baseline} normally (${change > 0 ? "+" : ""}${change}%)` +
        (event ? `, ${event}` : "");
    }
    ports.push(entry);
  }
  if (!ports.length) throw new Error("No complete port weeks");
  ports.sort((a, b) => a.nodeId.localeCompare(b.nodeId));
  console.log(`Port activity: ${ports.length} ports read, ${ports.filter((p) => p.dwellFactor > 1).length} off normal, to ${asOf}.`);
  return { asOf, ports };
}
