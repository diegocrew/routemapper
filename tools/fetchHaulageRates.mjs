/**
 * Refreshes src/phora/data/rates.json: diesel prices and exchange rates for PHORA.
 *
 * Usage: node tools/fetchHaulageRates.mjs
 */
import fs from "node:fs";
import { fetchHaulageRates } from "./feeds/haulageRates.mjs";

const FILE = new URL("../src/phora/data/rates.json", import.meta.url);
const previous = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : undefined;
const { diesel, rates } = await fetchHaulageRates(previous);
fs.writeFileSync(FILE, `${JSON.stringify({ diesel, rates }, null, 2)}\n`, "utf8");
for (const d of diesel) console.log(`Diesel ${d.country}: ${d.eurPerLitre} €/L without ${d.vatPercent}% VAT (${d.observedAt})`);
console.log(`1 € = ${rates.perEur.CZK} CZK = ${rates.perEur.PLN} PLN (${rates.observedAt})`);
