import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fetchJson } from "./lib/http.mjs";
import { CBP_URL } from "./feeds/cbp.mjs";
import { collectFlows, contextualise, crossingReadings, DAY, flowWarnings, pilotSummary, queueWarnings, recordObservation, updateEpisodes } from "./feeds/signals.mjs";
import { collectNotices, noticeWarnings, SOURCES } from "./feeds/operatorNotices.mjs";

const historyFile = new URL("./history/signals.json", import.meta.url);
const out = new URL("../public/signals.json", import.meta.url);
const read = (url) => JSON.parse(readFileSync(url, "utf8"));
const history = existsSync(historyFile) ? read(historyFile) : { rows: {}, sources: {}, episodes: [] };
const rows = new Map(Object.entries(history.rows));
const now = Date.now();
const collectedAt = new Date(now).toISOString();
const record = (row) => recordObservation(rows, row, collectedAt);

async function check(name, load) {
  const previous = history.sources[name];
  try {
    const result = await load();
    history.sources[name] = { checkedAt: collectedAt, lastSuccess: collectedAt };
    return result;
  } catch (error) {
    console.error(`${name}: ${error.message.slice(0, 140)}`);
    history.sources[name] = { checkedAt: collectedAt, lastSuccess: previous?.lastSuccess ?? null, failed: true };
  }
}

// Keep the published summaries for all hubs, not just the container pilot.
const ports = read(new URL("../src/data/portActivity.json", import.meta.url));
for (const p of ports.ports) record({ source: "IMF PortWatch", key: p.nodeId, target: "node", mode: "sea",
  metric: "calls", asOf: ports.asOf, recent: p.recent, baseline: p.baseline });
for (const c of read(new URL("../src/data/chokepoints.json", import.meta.url))) {
  record({ source: "IMF PortWatch", key: c.zoneId, target: "zone", mode: "sea",
    metric: "transits", asOf: c.asOf, recent: c.recent, baseline: c.baseline });
}

const today = collectedAt.slice(0, 10);
await Promise.all([
  history.lastFlowDay === today && !process.argv.includes("--refresh-flows") ? undefined
    : collectFlows(record, check).then(() => { history.lastFlowDay = today; }),
  check("CBP commercial lanes", async () => crossingReadings(await fetchJson(CBP_URL, { attempts: 1 })).forEach(record)),
  ...SOURCES.map((source) => check(source.name, async () => (await collectNotices(source)).forEach(record))),
]);

for (const [id, row] of rows) {
  const days = row.facts.crossing ? 70 : row.facts.metric === "notice" ? 90 : 400;
  if (now - Date.parse(row.collectedAt) > days * DAY) rows.delete(id);
}
const records = [...rows.values()];
const warnings = [...flowWarnings(records, now), ...queueWarnings(records, now), ...contextualise(noticeWarnings(records, now), records, now)];
history.episodes = updateEpisodes(history.episodes, warnings, collectedAt);
history.rows = Object.fromEntries(rows);
const episodes = history.episodes.map(({ id, firstSeen, endedAt, initial }) => ({ id, firstSeen, endedAt, label: initial.label }));
const sources = Object.entries(history.sources).map(([name, status]) => ({ name, ...status }));
const summary = {
  collectedAt, sources, warnings, episodes, pilot: pilotSummary(records), observations: rows.size,
  corrections: records.reduce((n, row) => n + (row.corrections?.length ?? 0), 0),
};
mkdirSync(new URL("./history/", import.meta.url), { recursive: true });
writeFileSync(historyFile, JSON.stringify(history, null, 2) + "\n");
writeFileSync(out, JSON.stringify(summary, null, 2) + "\n");
console.log(`${rows.size} observations; ${warnings.length} active signal(s); ${sources.filter((s) => s.failed).length} source(s) unavailable.`);
