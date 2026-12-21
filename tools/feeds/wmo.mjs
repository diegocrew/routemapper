/**
 * Severe weather warnings worldwide, from the WMO Severe Weather Information
 * Centre (SWIC), keyless.
 *
 * SWIC aggregates the official CAP warnings of ~150 national weather services
 * into one list of what is current, and mirrors each warning's full CAP
 * document. The list carries severity but no geometry; the CAP document
 * carries the polygon. So: take the list, keep Severe and Extreme, fetch those
 * documents, and reduce each warning's polygons to a circle like every other
 * hazard here.
 *
 * Known gaps, stated rather than papered over:
 * - The US is skipped here because nws.mjs already covers it, with zone
 *   outlines for alerts that carry no polygon.
 * - Some services identify areas only by code (most MeteoAlarm members, China's
 *   CMA, Serbia). Those warnings have no geometry to place and are counted and
 *   skipped, never guessed at.
 * - Event names arrive in dozens of languages, so mode scoping is by keyword:
 *   marine wording means ships, flood wording means a flood, the rest is
 *   severe weather for road and rail.
 *
 * Sanity check: somewhere on Earth there is always a current warning — SWIC
 * typically lists thousands. An empty list is an outage, not a calm planet.
 */
import { fetchJson, fetchText } from "../lib/http.mjs";
import { haversineKm, round3 } from "../lib/sphere.mjs";

const LIST = "https://severeweather.wmo.int/json/wmo_all.json";
const CAP_BASE = "https://severeweather.wmo.int/v2/cap-alerts";
const MIN_SEVERITY = 3; // SWIC's `s`: 3 = Severe, 4 = Extreme (2 = Moderate, 1 = Minor)
const SKIP_SOURCES = ["us-"]; // covered by nws.mjs
const MAX_DOCUMENTS = 400;
const CONCURRENCY = 6;
const BUFFER_KM = 10;
const RADIUS_RANGE_KM = [15, 300];

const SPECS = {
  weather: { kind: "weather", modes: ["truck", "rail"], surchargeEurPerKm: 1.7, security: 35 },
  flood: { kind: "flood", modes: ["truck", "rail"], surchargeEurPerKm: 2.6, security: 30 },
  marine: { kind: "weather", modes: ["sea"], surchargeEurPerKm: 0.44, security: 35 },
};

/**
 * Each service words its warnings in its own language: rain is "PLUIE" in
 * Algeria and "Dež" in Slovenia. The wording is matched once, here, to give both
 * an English name and what the warning affects. Matching in two places is how
 * Slovenian floods and Spanish coastal storms once ended up as plain land weather.
 *
 * Matched against lower-cased text with accents removed, first match wins, so
 * the specific comes before the general: a "lluvia y tormentas" is a thunderstorm.
 */
const EVENTS = [
  [/flash flood|hudournisk|crecida/, "Flash flood", SPECS.flood],
  [/flood|inundac|\bcrues?\b|inondation|poplav|паводок|павод|наводн|فيضان|سيول|洪水|alluvion|enchente|hochwasser|powod[zź]/, "Flood", SPECS.flood],
  [/tsunami/, "Tsunami", SPECS.marine],
  [/coster|oleaje|marejada|houle|vagues|submersion|\bwaves?\b|swell|\bsurf\b|coastal|\bseas?\b|marine|\bgale|storm surge|ressaca|\bmer\b|أمواج|шторм на море/, "High waves or coastal storm", SPECS.marine],
  [/cyclone|typhoon|hurrican|huracan|ciclon/, "Tropical cyclone", SPECS.weather],
  [/avalanch|snezni plaz|\balud|лавин/, "Avalanche", SPECS.weather],
  [/landslide|mudslide|mudflow|deslizamiento|glissement|zemeljski plaz|оползн|селев/, "Landslide", SPECS.weather],
  [/fire|incendi|пожар|pozar/, "Wildfire danger", SPECS.weather],
  [/thunder|tormenta|\borages?\b|nevihta|neurje|trovoada|gewitter|temporali|гроза|грозы|عواصف رعدية/, "Thunderstorms", SPECS.weather],
  [/dust|sand ?storm|calima|poussiere|пыльн|غبار/, "Dust or sand storm", SPECS.weather],
  [/winter storm|snow|neva|nieve|neige|снег|метел|sneg|blizzard|schnee|\bneve\b/, "Snow or winter storm", SPECS.weather],
  [/\bicing\b|\bising\b|\bice\b|\bicy\b|freezing rain|verglas|hielo|glatteis|гололед|poledic/, "Ice on roads", SPECS.weather],
  [/fog|brouillard|niebla|neblina|туман|ضباب|megla|nebel|nebbia/, "Fog", SPECS.weather],
  [/rain|pluie|lluvia|precipit|\bdez\b|дожд|chuva|\bregen|starkregen|pioggia|أمطار/, "Heavy rain", SPECS.weather],
  [/wind|\bvents?\b|viento|ветер|veter|vento|رياح|\bsturm|monsoon|squall/, "Strong wind", SPECS.weather],
  [/cold|low temp|frost|\bfrio|froid|мороз|\bmraz|helada|\bkalt/, "Extreme cold", SPECS.weather],
  [/heat|high temp|\bcalor|canicule|chaleur|жара|vrocin|hitze/, "Extreme heat", SPECS.weather],
  [/low water|estiaje/, "Low water", SPECS.weather],
];

const plain = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function classify(text) {
  const [, name, spec] = EVENTS.find(([pattern]) => pattern.test(plain(text))) ?? [null, null, SPECS.weather];
  return { ...spec, name };
}

const REGIONS = new Intl.DisplayNames(["en"], { type: "region" });
/** `dz-onm-fr` starts with the country. */
function countryOf(source) {
  const code = source.slice(0, 2).toUpperCase();
  try {
    return REGIONS.of(code === "UK" ? "GB" : code);
  } catch {
    return code;
  }
}

/** "Heavy rain, severe warning — Bouira, Algeria". Wording nobody has mapped yet is quoted rather than guessed at. */
export function warningLabel({ event, name, severity, area, source }) {
  const what = name ?? `Weather ("${event}")`;
  const level = severity >= 4 ? "extreme" : "severe";
  const where = [String(area ?? "").trim().slice(0, 80), countryOf(source)].filter(Boolean).join(", ");
  return `${what}, ${level} warning — ${where}`;
}

const MAX_AREAS_PER_WARNING = 25;

function circleAround(points) {
  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);
  const center = { lat: (Math.min(...lats) + Math.max(...lats)) / 2, lon: (Math.min(...lons) + Math.max(...lons)) / 2 };
  const spreadKm = Math.max(0, ...points.map((p) => haversineKm(p, center)));
  return { center, radiusKm: Math.min(RADIUS_RANGE_KM[1], Math.max(RADIUS_RANGE_KM[0], spreadKm + BUFFER_KM)) };
}

/**
 * CAP areas — `<polygon>lat,lon lat,lon …</polygon>` and `<circle>lat,lon
 * radiusKm</circle>`, with or without a namespace prefix — as one circle per
 * area. One warning can list dozens of separate districts across a country
 * (Colombia's do), and a single circle around all of them would sit in the
 * middle of the country covering none of them. The largest areas are kept
 * when a warning lists more than the cap.
 */
export function capAreas(xml) {
  const areas = [];
  for (const [, body] of xml.matchAll(/<(?:\w+:)?polygon>([^<]+)<\/(?:\w+:)?polygon>/g)) {
    const points = [];
    for (const pair of body.trim().split(/\s+/)) {
      const [lat, lon] = pair.split(",").map(Number);
      if (Number.isFinite(lat) && Number.isFinite(lon)) points.push({ lat, lon });
    }
    if (points.length) areas.push(circleAround(points));
  }
  for (const [, body] of xml.matchAll(/<(?:\w+:)?circle>([^<]+)<\/(?:\w+:)?circle>/g)) {
    const [latlon, radius] = body.trim().split(/\s+/);
    const [lat, lon] = (latlon ?? "").split(",").map(Number);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const radiusKm = Math.min(RADIUS_RANGE_KM[1], Math.max(RADIUS_RANGE_KM[0], (Number(radius) || 0) + BUFFER_KM));
    areas.push({ center: { lat, lon }, radiusKm });
  }
  return areas.sort((a, b) => b.radiusKm - a.radiusKm).slice(0, MAX_AREAS_PER_WARNING);
}

const tag = (xml, name) => xml.match(new RegExp(`<(?:\\w+:)?${name}>([^<]*)</(?:\\w+:)?${name}>`))?.[1]?.trim();

export async function fetchWorldWeatherZones() {
  const list = await fetchJson(LIST);
  if (!Array.isArray(list?.items)) throw new Error("Invalid WMO SWIC list");
  if (list.items.length === 0) throw new Error("WMO SWIC lists no warnings anywhere; treating as a feed outage.");

  const now = Date.now();
  const wanted = list.items
    .map((item) => ({ item, path: item.capURL ?? item.url }))
    .filter(({ item, path }) =>
      path && item.s >= MIN_SEVERITY && !SKIP_SOURCES.some((p) => path.startsWith(p)) &&
      !(Date.parse(`${item.expires}Z`) < now))
    .slice(0, MAX_DOCUMENTS);

  const zones = [];
  let unplaced = 0;
  const queue = [...wanted];
  const worker = async () => {
    while (queue.length) {
      const { item, path } = queue.shift();
      let xml;
      try {
        xml = await fetchText(`${CAP_BASE}/${path}`, { attempts: 1, timeoutMs: 15000 });
      } catch {
        unplaced++;
        continue;
      }
      const areas = capAreas(xml);
      if (areas.length === 0) {
        unplaced++;
        continue;
      }
      const event = tag(xml, "event") ?? item.event ?? "Severe weather";
      // The event says what it is; the headline is only a fallback, since it often mentions side effects.
      const named = classify(event);
      const spec = named.name ? named : classify(`${event} ${item.headline ?? ""}`);
      const source = path.split("/")[0];
      const expires = Date.parse(tag(xml, "expires") ?? `${item.expires}Z`);
      const baseId = `wmo_${source}_${String(item.id).split(/[.:]/).slice(-3).join("_")}`.toLowerCase().replace(/[^a-z0-9_]/g, "").slice(0, 76);
      areas.forEach((area, i) => {
        zones.push({
          id: areas.length > 1 ? `${baseId}_${i}` : baseId,
          label: warningLabel({ event, name: spec.name, severity: item.s, area: item.areaDesc, source }),
          security: spec.security,
          access: "hazard",
          surchargeEurPerKm: spec.surchargeEurPerKm,
          tollEur: 0,
          hazardKind: spec.kind,
          modes: spec.modes,
          detectedAt: new Date(Date.parse(`${item.sent}Z`) || now).toISOString(),
          ...(Number.isFinite(expires) ? { activeUntil: new Date(expires).toISOString(), endsByForecast: true } : {}),
          center: [round3(area.center.lon), round3(area.center.lat)],
          radiusKm: Math.round(area.radiusKm),
        });
      });
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));

  console.log(`WMO SWIC: ${wanted.length} Severe/Extreme warnings outside the US; ${wanted.length - unplaced} placed as ${zones.length} areas, ${unplaced} without geometry.`);
  const seen = new Set();
  return zones.filter((z) => !seen.has(z.id) && seen.add(z.id));
}
