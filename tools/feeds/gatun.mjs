/**
 * Panama Canal draft restrictions, inferred from Gatun Lake's level. Keyless;
 * the Panama Canal Authority (ACP) publishes the daily level since 1965.
 *
 * The canal's locks are fed by gravity from Gatun Lake, so the lake is the
 * canal's capacity: as it drops, the ACP lowers the maximum draft and then the
 * number of daily transits. In the 2023-24 drought the lake fell to ~24.1 m and
 * transits were cut by more than a third, with weeks-long queues.
 *
 * PortWatch (portwatch.mjs) already measures Panama's throughput, but only
 * after the fact, and can't say *why* it is down. The lake is the leading
 * indicator. The thresholds below are approximations of the ACP's published
 * draft tables, not a reproduction of them: normal operations comfortably
 * above 25 m, restrictions tightening steadily below it.
 */
import { fetchText } from "../lib/http.mjs";

const CSV = "https://evtms-rpts.pancanal.com/eng/h2o/Download_Gatun_Lake_Water_Level_History.csv";
const MAX_AGE_DAYS = 7;
const M_PER_FT = 0.3048; // the ACP publishes feet
const NORMAL_M = 25;
const DELAY_PER_M = 0.26; // each metre below normal ≈ 26% longer — 24.1 m gives the ~1.25x of late 2023
const MAX_DELAY = 1.6;

export async function fetchGatunConditions() {
  const lines = (await fetchText(CSV)).trim().split("\n");
  const header = lines[0].split(",").map((h) => h.trim().toUpperCase());
  const dateIdx = header.findIndex((h) => h.startsWith("DATE"));
  const levelIdx = header.findIndex((h) => h.includes("LEVEL"));
  if (dateIdx < 0 || levelIdx < 0) throw new Error("Invalid Gatun Lake CSV");

  const latest = lines
    .slice(1)
    .map((l) => l.split(","))
    .map((c) => ({ date: c[dateIdx]?.trim(), level: Number((Number(c[levelIdx]) * M_PER_FT).toFixed(2)) }))
    .filter((r) => Number.isFinite(r.level) && Number.isFinite(Date.parse(r.date)))
    .sort((a, b) => a.date.localeCompare(b.date))
    .at(-1);
  if (!latest) throw new Error("Gatun Lake CSV has no readings");
  const ageDays = (Date.now() - Date.parse(`${latest.date}T00:00:00Z`)) / 86_400_000;
  if (ageDays > MAX_AGE_DAYS) throw new Error(`Gatun Lake's latest reading is ${Math.floor(ageDays)} days old; treating as a feed outage.`);
  // The lake has never been near these bounds; a reading outside them is a units or parsing error.
  if (latest.level < 21 || latest.level > 29) throw new Error(`Implausible Gatun Lake level ${latest.level} m`);

  console.log(`Gatun Lake: ${latest.level} m on ${latest.date} (restrictions modelled below ${NORMAL_M} m)`);
  if (latest.level >= NORMAL_M) return [];
  const delayFactor = Math.min(MAX_DELAY, 1 + (NORMAL_M - latest.level) * DELAY_PER_M);
  return [{
    zoneId: "panama_canal",
    delayFactor: Number(delayFactor.toFixed(2)),
    label: `Gatun Lake at ${latest.level} m (${latest.date}) — below ${NORMAL_M} m, Panama draft/transit restrictions likely`,
    source: "Panama Canal Authority",
    detectedAt: new Date(`${latest.date}T00:00:00Z`).toISOString(),
  }];
}
