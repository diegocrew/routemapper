/**
 * Sea ice from NSIDC's MASIE product (Multisensor Analyzed Sea Ice Extent,
 * produced with the US National Ice Center), keyless: daily ice extent in km²
 * for each Arctic region, back to 2006.
 *
 * zones.json already knows when ice is *usual* — `baltic_ice` slows ships in
 * Jan–Mar, `northern_sea_route` is closed Dec–Jun. This is the measured
 * overlay: how today's ice compares with the same date in other years. Like
 * every condition, it can only slow a corridor, and it multiplies with the
 * seasonal factor, so it only fires when there is *more* ice than usual for
 * the date. An early freeze in December or a late-clinging pack in July is
 * what it is for; an ordinary February is already priced in.
 *
 * The anomaly is measured against the region's typical winter maximum rather
 * than the same-day median, because the median is near zero for much of the
 * year and a ratio against it would turn a few hundred km² into a crisis.
 */
import { fetchText } from "../lib/http.mjs";

const CSV = "https://noaadata.apps.nsidc.org/NOAA/G02186/masie_4km_allyears_extent_sqkm.csv";
const MAX_AGE_DAYS = 7;
const WINDOW_DAYS = 3; // same-date baseline uses ± this many days of each past year
const MAX_EXTRA_DELAY = 0.5; // ice at a full winter maximum's worth above normal adds 50%
const MIN_REPORTED_DELAY = 1.05;

/** Zones whose ice is measured, and the MASIE region column(s) that cover them. */
const REGIONS = [
  { zoneId: "baltic_ice", label: "Baltic Sea", columns: ["Baltic_Sea"] },
  {
    zoneId: "northern_sea_route",
    label: "Northern Sea Route (Kara–Laptev–East Siberian–Chukchi)",
    columns: ["Kara_Sea", "Laptev_Sea", "East_Siberian_Sea", "Chukchi_Sea"],
  },
  { zoneId: "okhotsk_ice", label: "Sea of Okhotsk", columns: ["Sea_of_Okhotsk"] },
  { zoneId: "bering_ice", label: "Bering Sea", columns: ["Bering_Sea"] },
  { zoneId: "hudson_bay_ice", label: "Hudson Bay", columns: ["Hudson_Bay"] },
  { zoneId: "bohai_ice", label: "Bohai & northern Yellow Sea", columns: ["Yellow_Sea"] },
  // St. Lawrence is left out: MASIE only reports it lumped in with Baffin Bay, whose ice is many times larger.
];

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

/** "2026338" → { year: 2026, doy: 338 } */
const parseYyyyddd = (s) => ({ year: Number(s.slice(0, 4)), doy: Number(s.slice(4)) });

export function parseMasie(text) {
  const lines = text.trim().split("\n");
  const headerIdx = lines.findIndex((l) => l.trim().startsWith("yyyyddd"));
  if (headerIdx < 0) throw new Error("Invalid MASIE CSV: no header");
  // Columns look like "(13) Baltic_Sea".
  const header = lines[headerIdx].split(",").map((h) => h.trim().replace(/^\(\d+\)\s*/, ""));
  const rows = [];
  for (const line of lines.slice(headerIdx + 1)) {
    const cells = line.split(",").map((c) => c.trim());
    if (!/^\d{7}$/.test(cells[0])) continue;
    const row = { ...parseYyyyddd(cells[0]) };
    header.forEach((name, i) => {
      if (i > 0) row[name] = cells[i] === "" ? NaN : Number(cells[i]);
    });
    rows.push(row);
  }
  return { header, rows };
}

/** Delay factor for one region on the latest day, or null if ice is at or below normal. */
export function iceAnomaly(rows, columns) {
  const extent = (row) => columns.reduce((sum, c) => sum + row[c], 0);
  const latest = rows.at(-1);
  const today = extent(latest);
  if (!Number.isFinite(today)) return null;

  const past = rows.filter((r) => r.year < latest.year && Number.isFinite(extent(r)));
  const sameDate = past.filter((r) => Math.abs(r.doy - latest.doy) <= WINDOW_DAYS).map(extent);
  const yearlyMax = Object.values(
    past.reduce((acc, r) => ({ ...acc, [r.year]: Math.max(acc[r.year] ?? 0, extent(r)) }), {}),
  );
  if (sameDate.length < 5 || yearlyMax.length < 5) return null;

  const normal = median(sameDate);
  const winterMax = median(yearlyMax);
  if (!(winterMax > 0)) return null;
  const excess = Math.max(0, today - normal) / winterMax;
  return { today, normal, delayFactor: 1 + MAX_EXTRA_DELAY * Math.min(1, excess) };
}

export async function fetchSeaIceConditions() {
  const { header, rows } = parseMasie(await fetchText(CSV));
  if (rows.length === 0) throw new Error("MASIE CSV has no rows");
  const latest = rows.at(-1);
  const latestMs = Date.UTC(latest.year, 0, 1) + (latest.doy - 1) * 86_400_000;
  const ageDays = (Date.now() - latestMs) / 86_400_000;
  if (ageDays > MAX_AGE_DAYS) throw new Error(`MASIE's latest day is ${Math.floor(ageDays)} days old; treating as a feed outage.`);

  const detectedAt = new Date(latestMs).toISOString();
  const conditions = [];
  for (const region of REGIONS) {
    if (region.columns.some((c) => !header.includes(c))) throw new Error(`MASIE CSV lacks a column for ${region.label}`);
    const result = iceAnomaly(rows, region.columns);
    if (!result) continue;
    const km = (v) => `${Math.round(v / 1000).toLocaleString("en-US")}k km²`;
    console.log(`${region.label}: ${km(result.today)} of ice vs ${km(result.normal)} normal for the date`);
    if (result.delayFactor < MIN_REPORTED_DELAY) continue;
    conditions.push({
      zoneId: region.zoneId,
      delayFactor: Number(result.delayFactor.toFixed(2)),
      label: `${region.label}: ${km(result.today)} of sea ice, above the ${km(result.normal)} normal for the date`,
      source: "NSIDC/NIC MASIE",
      detectedAt,
    });
  }
  return conditions;
}
