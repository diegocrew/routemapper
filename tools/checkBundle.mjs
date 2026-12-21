/**
 * Fails when the main script grows past its budget. Hazard, node and route data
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
const name = /assets\/(index-[\w-]+\.js)/.exec(html)?.[1];
if (!name) throw new Error("dist/index.html names no main script; run npm run build first");
const code = fs.readFileSync(new URL(name, assets));
const gzipKb = gzipSync(code).length / 1000;
console.log(`Main script: ${(code.length / 1e6).toFixed(2)} MB, ${gzipKb.toFixed(0)} kB gzipped (budget ${BUDGET_GZIP_KB} kB).`);
if (gzipKb > BUDGET_GZIP_KB) {
  console.error("error: over budget. Load optional data on demand, as the undersea cables are, or raise the budget on purpose.");
  process.exitCode = 1;
}
