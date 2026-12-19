/**
 * Government travel advisories per country, from the US State Department and
 * Global Affairs Canada. Both keyless.
 *
 * They are written for travellers, not freight, so only the top two levels
 * count. The two governments are averaged: one of them alone has diplomatic
 * quarrels of its own, and a country both tell people to avoid is a stronger
 * signal than one only one of them does.
 *
 * Australia's Smartraveller would be a third, but its export endpoint resets
 * automated connections.
 */
import { fetchJson, fetchText } from "../lib/http.mjs";

const STATE = "https://travel.state.gov/_res/rss/TAsTWs.xml";
const CANADA = "https://data.international.gc.ca/travel-voyage/index-alpha-eng.json";
/** Both list ~200 countries; far fewer means a broken response, not a calmer world. */
const MIN_COUNTRIES = 100;

/** Severity 0-1. State runs 1-4 and Canada 0-3; "reconsider" is half weight, "do not travel" full. */
const STATE_SEVERITY = { 1: 0, 2: 0, 3: 0.5, 4: 1 };
const CANADA_SEVERITY = { 0: 0, 1: 0, 2: 0.5, 3: 1 };

/** Their names for countries this repo calls something else, after `normalise`. */
const ALIASES = {
  "burma": "myanmar",
  "burma (myanmar)": "myanmar",
  "cote d'ivoire": "ivory coast",
  "cote d'ivoire (ivory coast)": "ivory coast",
  "congo (kinshasa)": "dr congo",
  "democratic republic of the congo": "dr congo",
  "democratic republic of congo (kinshasa)": "dr congo",
  "republic of the congo": "congo",
  "republic of congo": "congo",
  "republic of congo (brazzaville)": "congo",
  "cabo verde": "cape verde",
  "federated states of micronesia": "micronesia",
  "micronesia (fsm)": "micronesia",
  "west bank": "palestine",
  // This repo's name for Hong Kong, the only node under it.
  "china (sar)": "hong kong",
  "north korea (democratic people's republic of korea)": "north korea",
  "korea, north (dprk)": "north korea",
  "korea, south": "south korea",
  "czechia": "czech republic",
  "turkiye": "turkey",
  "timor-leste (east timor)": "timor-leste",
  "israel, the west bank and gaza": "israel",
  "israel and palestine": "israel",
  "mainland china": "china",
  "kyrgyz republic": "kyrgyzstan",
  "swaziland": "eswatini",
};

export function normaliseCountry(name) {
  const plain = name
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/&amp;/g, "&").replace(/[\u2018\u2019]/g, "'")
    .toLowerCase().replace(/^the /, "").replace(/\s+/g, " ").trim();
  return ALIASES[plain] ?? plain;
}

export function parseStateAdvisories(xml) {
  const levels = new Map();
  for (const [, title] of xml.matchAll(/<item>[\s\S]*?<title>([^<]+)<\/title>/g)) {
    const match = /^(.*?)\s*[-\u2013]\s*Level (\d)/.exec(title);
    if (match) levels.set(normaliseCountry(match[1].replace(/ travel advisory$/i, "")), STATE_SEVERITY[match[2]] ?? 0);
  }
  return levels;
}

export function parseCanadaAdvisories(body) {
  return new Map(
    Object.values(body?.data ?? {}).map((entry) => [
      normaliseCountry(entry.eng.name),
      CANADA_SEVERITY[entry["advisory-state"]] ?? 0,
    ]),
  );
}

/** Mean severity (0-1) per country, over whichever governments answered. Keys are normalised names. */
export async function fetchTravelAdvisories() {
  const sources = [
    ["US State Department", async () => parseStateAdvisories(await fetchText(STATE))],
    ["Global Affairs Canada", async () => parseCanadaAdvisories(await fetchJson(CANADA))],
  ];
  const answered = [];
  for (const [label, load] of sources) {
    try {
      const levels = await load();
      if (levels.size < MIN_COUNTRIES) throw new Error(`only ${levels.size} countries parsed`);
      answered.push(levels);
    } catch (error) {
      console.error(`${label} advisories unavailable: ${error.message}`);
    }
  }
  if (answered.length === 0) throw new Error("no advisory source answered");

  const severity = new Map();
  for (const name of new Set(answered.flatMap((levels) => [...levels.keys()]))) {
    const values = answered.map((levels) => levels.get(name)).filter((v) => v !== undefined);
    severity.set(name, values.reduce((sum, v) => sum + v, 0) / values.length);
  }
  return severity;
}
