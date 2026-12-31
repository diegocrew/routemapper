/**
 * Fails when the main page's scripts grow past its budget. Hazard, node and route data
 * are part of it, and the hazard feeds alone move it by tens of kB from day to
 * day, so the budget leaves about a tenth of headroom over the measured size.
 *
 * Usage: npm run build && node tools/checkBundle.mjs
 */
import fs from "node:fs";
import { gzipSync } from "node:zlib";

const BUDGET_GZIP_KB = 925; // 841 kB on 2026-12-21

const assets = new URL("../dist/assets/", import.meta.url);
const html = fs.readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");
// Everything the page loads up front, chunks it shares with PHORA included.
const names = [...new Set([...html.matchAll(/assets\/([\w.-]+\.js)/g)].map((m) => m[1]))];
if (names.length === 0) throw new Error("dist/index.html names no main script; run npm run build first");
const files = names.map((name) => fs.readFileSync(new URL(name, assets)));
const size = files.reduce((sum, code) => sum + code.length, 0);
const gzipKb = files.reduce((sum, code) => sum + gzipSync(code).length, 0) / 1000;
console.log(`Main scripts: ${(size / 1e6).toFixed(2)} MB, ${gzipKb.toFixed(0)} kB gzipped (budget ${BUDGET_GZIP_KB} kB).`);
if (gzipKb > BUDGET_GZIP_KB) {
  console.error("error: over budget. Load optional data on demand, as the undersea cables are, or raise the budget on purpose.");
  process.exitCode = 1;
}
