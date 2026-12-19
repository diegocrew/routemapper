/**
 * Refreshes src/data/marketRates.json: the latest freight and fuel prices.
 * What they do to a rate is decided in src/engine/marketRates.ts, from the
 * reference levels and cost shares under `market` in costs.config.json.
 *
 * Usage: node tools/fetchMarketRates.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { fetchMarketSeries } from "./feeds/marketRates.mjs";

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/data/marketRates.json");
const previous = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : [];

const series = await fetchMarketSeries(previous);
fs.writeFileSync(FILE, `${JSON.stringify(series, null, 2)}\n`, "utf8");
for (const s of series) console.log(`${s.label}: ${s.value} ${s.unit} (${s.observedAt})`);
