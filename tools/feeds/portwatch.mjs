/**
 * Chokepoint throughput from IMF PortWatch, which estimates daily transits from
 * the AIS signals of ~90,000 ships. Keyless.
 *
 * The zones in zones.json price a chokepoint as a constant: Suez costs its toll
 * whether the canal is running normally or at half rate. This measures whether
 * it is running normally, by comparing the last week of transits against the
 * same chokepoint's own long-run median.
 *
 * What "below normal" means is genuinely ambiguous, and worth stating rather
 * than dressing up. Panama in the 2023-24 drought was a *capacity* restriction:
 * ships queued. Suez after 2023 is *avoidance*: ships went round the Cape
 * instead. Throughput alone cannot tell those apart. But both are reasons to
 * prefer another routing, so the model treats a chokepoint well below its own
 * normal as friction without claiming to know which kind — the comparison is
 * against its own history, so no cross-chokepoint calibration is implied
 * either.
 */
import { fetchJson } from "../lib/http.mjs";

export const PORTWATCH_ROOT = "https://services9.arcgis.com/weJ1QsnbMYJlCHdG/arcgis/rest/services";
const SERVICE = `${PORTWATCH_ROOT}/Daily_Chokepoints_Data/FeatureServer/0/query`;

/** PortWatch's chokepoint names, against the zone each one corresponds to. */
export const CHOKEPOINTS = {
  "Suez Canal": "suez_canal",
  "Panama Canal": "panama_canal",
  "Bab el-Mandeb Strait": "bab_el_mandeb",
  "Strait of Hormuz": "hormuz",
  "Malacca Strait": "malacca",
  "Bosporus Strait": "turkish_straits",
  "Taiwan Strait": "taiwan_strait",
  "Gibraltar Strait": "gibraltar",
  "Dover Strait": "dover_strait",
  "Korea Strait": "korea_strait",
  "Lombok Strait": "lombok_strait",
  "Cape of Good Hope": "cape_of_good_hope",
  "Kerch Strait": "azov_sea",
  "Oresund Strait": "oresund",
  "Magellan Strait": "magellan_strait",
  "Sunda Strait": "sunda_strait",
  "Makassar Strait": "makassar_strait",
  "Luzon Strait": "luzon_strait",
  "Balabac Strait": "balabac_strait",
  "Mindoro Strait": "mindoro_strait",
  "Ombai Strait": "ombai_strait",
  "Torres Strait": "torres_strait",
  "Bohai Strait": "bohai_strait",
  "Tsugaru Strait": "tsugaru_strait",
  "Bering Strait": "bering_strait",
  "Windward Passage": "windward_passage",
  "Mona Passage": "mona_passage",
  "Yucatan Channel": "yucatan_channel",
};

const RECENT_DAYS = 7;
/**
 * Two years, not six months. Over 180 days a lasting closure becomes its own
 * baseline: by December 2026 Hormuz had fallen from 85 transits a day to 1, and
 * a half-year median of 4 read that as "too quiet to judge" — the most
 * disrupted strait on the planet was the one the model saw nothing wrong with.
 */
const BASELINE_DAYS = 730;
/** How much of the series is kept for the history chart. */
const HISTORY_DAYS = 180;
/** Below this share of its own median, a chokepoint is not operating normally. */
const DISRUPTED_BELOW = 0.8;
/** However bad the ratio looks, one chokepoint should not triple a voyage on its own. */
const MAX_DELAY_FACTOR = 2;
/** A chokepoint this quiet cannot support a ratio: at three a day, one ship either way reads as a 33% collapse. */
const MIN_BASELINE_TRANSITS = 10;
/** PortWatch runs about a week behind; well past that, a reading says nothing about now. */
const MAX_READING_AGE_DAYS = 21;
const DAY_MS = 86_400_000;

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.length === 0 ? 0 : sorted[sorted.length >> 1];
};

/** ArcGIS reports most failures as HTTP 200 with an `error` body. */
export async function queryPortWatch(url, params) {
  const body = await fetchJson(`${url}?${new URLSearchParams({ f: "json", ...params })}`, { attempts: 2 });
  if (body.error) throw new Error(`query rejected: ${JSON.stringify(body.error).slice(0, 120)}`);
  return (body.features ?? []).map((f) => f.attributes);
}

async function readChokepoint(name, zoneId) {
  const rows = await queryPortWatch(SERVICE, {
    where: `portname='${name.replace(/'/g, "''")}'`,
    outFields: "date,n_total",
    orderByFields: "date DESC",
    resultRecordCount: String(BASELINE_DAYS),
  });
  const series = rows.filter((r) => Number.isFinite(r.n_total));
  if (series.length < RECENT_DAYS * 3) throw new Error(`only ${series.length} days returned`);
  const counts = series.map((r) => r.n_total);
  return {
    zoneId,
    name,
    /** Last day covered, which is what freshness is judged on — not when we asked. */
    asOf: series[0].date,
    recent: median(counts.slice(0, RECENT_DAYS)),
    baseline: median(counts),
    /** Oldest first, one value per day, ending at `asOf`. */
    daily: counts.slice(0, HISTORY_DAYS).reverse(),
  };
}

/**
 * Every chokepoint's reading. One that cannot be fetched keeps its previous
 * record, whose `asOf` goes on ageing, so a dead feed shows as old data rather
 * than as a strait with no traffic.
 */
export async function fetchChokepointReadings(previous = []) {
  const readings = await Promise.all(
    Object.entries(CHOKEPOINTS).map(([name, zoneId]) =>
      readChokepoint(name, zoneId).catch((error) => {
        console.error(`PortWatch: ${name} unavailable: ${error.message}`);
        return previous.find((r) => r.zoneId === zoneId);
      }),
    ),
  );
  return readings.filter((r) => r !== undefined);
}

export function chokepointConditions(readings, now = new Date()) {
  const conditions = [];
  for (const { zoneId, name, asOf, recent, baseline } of readings) {
    if (baseline < MIN_BASELINE_TRANSITS) continue;
    if (now.getTime() - Date.parse(asOf) > MAX_READING_AGE_DAYS * DAY_MS) continue;
    const share = recent / baseline;
    if (share >= DISRUPTED_BELOW) continue;

    // Time scales as the inverse of throughput: half the transits, twice the wait.
    const delayFactor = Math.min(MAX_DELAY_FACTOR, Number((1 / Math.max(share, 0.1)).toFixed(2)));
    conditions.push({
      zoneId,
      delayFactor,
      label:
        `${name}: ${recent} transits/day against a ${baseline}/day two-year median ` +
        `(${Math.round((1 - share) * 100)}% below normal)`,
      source: "IMF PortWatch",
      detectedAt: now.toISOString(),
    });
  }
  console.log(`PortWatch: ${conditions.length} of ${readings.length} chokepoints below normal.`);
  return conditions;
}
