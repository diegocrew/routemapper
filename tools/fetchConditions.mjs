/**
 * Refreshes src/data/zoneConditions.json: how the corridors in zones.json are
 * running right now, as opposed to how they usually run. Also writes the
 * chokepoint readings behind it (chokepoints.json, with 180 days of history)
 * and how busy each seaport is (portActivity.json).
 *
 * The zones themselves are static — a chokepoint's toll, a river's usual
 * seasonal low. This is the measured overlay: Suez transits against Suez's own
 * baseline, Danube gauges against their own long-run statistics. Nothing here
 * creates or closes a zone; it only makes crossing one slower, which is why a
 * failed fetch costs accuracy rather than correctness.
 *
 * Its own pipeline because of cadence. PortWatch republishes weekly and the
 * river gauges every fifteen minutes, so daily sits sensibly between the two:
 * often enough to catch a river dropping, rare enough not to hammer a weekly
 * dataset. Natural hazards need six-hourly and conflict needs monthly; this
 * belongs with neither.
 *
 * Usage: node tools/fetchConditions.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { loadLocalEnv } from "./lib/env.mjs";
import { readCuratedNodes } from "./lib/nodes.mjs";
import { chokepointConditions, fetchChokepointReadings } from "./feeds/portwatch.mjs";
import { fetchPortActivity } from "./feeds/portActivity.mjs";
import { fetchWaterLevelConditions } from "./feeds/waterLevels.mjs";
import { fetchSeaIceConditions } from "./feeds/seaIce.mjs";
import { fetchGatunConditions } from "./feeds/gatun.mjs";

loadLocalEnv();

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (file) => JSON.parse(fs.readFileSync(path.join(ROOT, "src/data", file), "utf8"));

const readings = await fetchChokepointReadings(read("chokepoints.json"));
fs.writeFileSync(
  path.join(ROOT, "src/data/chokepoints.json"),
  `[\n${readings.map((r) => JSON.stringify(r)).join(",\n")}\n]\n`,
  "utf8",
);

// On failure the previous file stays: it is dated, and the engine ignores it
// once that date is too old to describe the present.
await fetchPortActivity(readCuratedNodes(ROOT).filter((n) => n.kind === "seaport"))
  .then(({ asOf, ports }) =>
    fs.writeFileSync(
      path.join(ROOT, "src/data/portActivity.json"),
      `{"asOf":${JSON.stringify(asOf)},"ports":[\n${ports.map((p) => JSON.stringify(p)).join(",\n")}\n]}\n`,
      "utf8",
    ),
  )
  .catch((error) => console.error(`port activity failed, keeping the previous file: ${error.message}`));

const results = await Promise.all([
  chokepointConditions(readings),
  fetchWaterLevelConditions().catch((error) => {
    console.error(`water level conditions failed: ${error.message}`);
    return [];
  }),
  fetchSeaIceConditions().catch((error) => {
    console.error(`sea ice conditions failed: ${error.message}`);
    return [];
  }),
  fetchGatunConditions().catch((error) => {
    console.error(`Gatun Lake conditions failed: ${error.message}`);
    return [];
  }),
]);

// A condition on a zone that does not exist can never apply, and would fail
// validation later with a much less obvious message than this one.
const zoneIds = new Set(read("zones.json").map((z) => z.id));
const known = results.flat().filter((c) => {
  if (zoneIds.has(c.zoneId)) return true;
  console.error(`dropping condition for unknown zone ${c.zoneId}`);
  return false;
});

// The engine keeps one condition per zone. Two sources can describe the same
// zone — PortWatch sees Panama's transits fall, Gatun Lake says why — and they
// measure one effect, so multiplying them would count it twice. The worse
// reading governs, and both labels are kept.
const byZone = new Map();
for (const c of known) {
  const prev = byZone.get(c.zoneId);
  if (!prev) {
    byZone.set(c.zoneId, c);
    continue;
  }
  const [worse, other] = c.delayFactor > prev.delayFactor ? [c, prev] : [prev, c];
  byZone.set(c.zoneId, {
    ...worse,
    label: `${worse.label}; ${other.label}`,
    source: `${worse.source} + ${other.source}`,
  });
}
const conditions = [...byZone.values()];

conditions.sort((a, b) => a.zoneId.localeCompare(b.zoneId));
fs.writeFileSync(
  path.join(ROOT, "src/data/zoneConditions.json"),
  conditions.length === 0 ? "[]\n" : `[\n${conditions.map((c) => JSON.stringify(c)).join(",\n")}\n]\n`,
  "utf8",
);

for (const c of conditions) console.log(`  x${c.delayFactor.toFixed(2)}  ${c.label}`);
console.log(`\n${conditions.length} zone(s) not running normally.`);
