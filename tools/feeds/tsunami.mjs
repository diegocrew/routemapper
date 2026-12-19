/**
 * Tsunami warnings from the two US warning centres, keyless: Palmer (Alaska and
 * the American coasts) and Honolulu (the Pacific, with the Caribbean).
 *
 * Both feeds always carry their latest bulletin, and nearly all of those are
 * "Information": an earthquake happened and there is no threat. Only a warning,
 * watch, advisory or threat becomes a zone. It is centred on the earthquake and
 * sized by severity, which is a stand-in for the real coastline list.
 *
 * The Indian Ocean has its own centres (Australia, India, Indonesia), which
 * publish no feed these tools can read.
 */
import { fetchText } from "../lib/http.mjs";
import { haversineKm, round3 } from "../lib/sphere.mjs";

const FEEDS = ["https://www.tsunami.gov/events/xml/PAAQAtom.xml", "https://www.tsunami.gov/events/xml/PHEBAtom.xml"];
/** Worst first; the first word found in the bulletin's category decides. */
const LEVELS = [
  { word: "warning", radiusKm: 1000, security: 10 },
  { word: "threat", radiusKm: 1000, security: 10 },
  { word: "watch", radiusKm: 700, security: 20 },
  { word: "advisory", radiusKm: 500, security: 25 },
];
const VALID_HOURS = 24;
const SAME_EVENT_KM = 300;
const SURCHARGE_EUR_PER_KM = 4.4;

const pick = (xml, pattern) => pattern.exec(xml)?.[1]?.replace(/\s+/g, " ").trim();

export function parseTsunamiFeed(xml) {
  if (!/<feed[\s>]/.test(xml)) throw new Error("Invalid tsunami feed");
  return [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map(([, entry]) => ({
    place: pick(entry, /<title>([\s\S]*?)<\/title>/),
    at: Date.parse(pick(entry, /<updated>([\s\S]*?)<\/updated>/) ?? ""),
    lat: Number(pick(entry, /<geo:lat>([\s\S]*?)<\/geo:lat>/)),
    lon: Number(pick(entry, /<geo:long>([\s\S]*?)<\/geo:long>/)),
    category: pick(entry, /Category:<\/strong>([^<]*)</) ?? "",
    magnitude: pick(entry, /Preliminary Magnitude:\s*<\/strong>\s*([\d.]+)/),
  }));
}

export async function fetchTsunamiZones(now = new Date()) {
  const bulletins = (await Promise.all(FEEDS.map((url) => fetchText(url)))).flatMap(parseTsunamiFeed);
  const threats = bulletins
    .map((b) => ({ ...b, level: LEVELS.findIndex(({ word }) => b.category.toLowerCase().includes(word)) }))
    .filter((b) => b.level >= 0 && Number.isFinite(b.lat) && Number.isFinite(b.lon))
    .filter((b) => now.getTime() - b.at < VALID_HOURS * 3600_000)
    .sort((a, b) => a.level - b.level);

  // Both centres report the same earthquake; the more serious reading stands.
  const events = threats.filter((b, i) => !threats.slice(0, i).some((a) => haversineKm(a, b) < SAME_EVENT_KM));
  return events.map((b) => {
    const { word, radiusKm, security } = LEVELS[b.level];
    return {
      id: `tsunami_${new Date(b.at).toISOString().slice(0, 13).replace(/\D/g, "")}_${Math.round(b.lat)}_${Math.round(b.lon)}`,
      label: `Tsunami ${word}${b.magnitude ? `, M${b.magnitude} earthquake` : ""} — ${b.place ?? "location unknown"}`,
      security,
      access: "hazard",
      surchargeEurPerKm: SURCHARGE_EUR_PER_KM,
      tollEur: 0,
      hazardKind: "tsunami",
      modes: ["sea"],
      detectedAt: new Date(b.at).toISOString(),
      activeUntil: new Date(b.at + VALID_HOURS * 3600_000).toISOString(),
      center: [round3(b.lon), round3(b.lat)],
      radiusKm,
    };
  });
}
