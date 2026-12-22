import cities from "all-the-cities";
import { XMLParser } from "fast-xml-parser";

const fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const places = new Map();
for (const city of cities) {
  if (city.population < 50000 && city.featureCode !== "PPLC") continue;
  const key = fold(city.name);
  if (key.length < 4) continue;
  places.set(key, places.has(key) ? null : city);
}
places.set("new york", places.get("new york city"));
places.set("brne", places.get("brno"));
for (const alias of ["praha", "praze", "prahy"]) places.set(alias, places.get("prague"));
for (const alias of ["bratislave", "bratislavy"]) places.set(alias, places.get("bratislava"));

const headquarters = [
  [/\bmuziker\w*/, "Bratislava", "SK"],
  [/\bfio ?bank\w*|\buct\w*\s+(?:vo?|u)\s+fio\b|\bfio\b.*\buct\w*/, "Prague", "CZ"],
  [/\busps\b|us postal service/, "Washington, D.C.", "US"],
  [/\beurostar\b|\bhmrc\b/, "London", "GB"],
  [/\byazio\b/, "Erfurt", "DE"],
  [/\bnestle\b/, "Vevey", "CH"],
  [/\bqueensland health\b/, "Brisbane", "AU"],
].map(([pattern, name, code]) => ({ pattern, place: cities.find((c) => c.name === name && c.country === code) }));

const incident = /cyber[- ]?attack|ransomware|data breach|cyber incident|hacked|hackers (?:accessed|stole)|ddos|kybernetick\w+ (?:utok|incident)|kyberutok|unik dat|hackeri|ciberataque|cyberattaque|cyberangriff|attacco informatico|ataque cibernetico|cyberatak|кибератак|サイバー攻撃|网络攻击/;
const advisory = /\b(?:simulation|drill|exercise|prevention|webinar|how to|could|risk of|prepare for|warns? of|threat of)\b/;

function locate(text) {
  const name = fold(text);
  const matches = headquarters.filter(({ pattern }) => pattern.test(name));
  if (matches.length > 1) return;
  const words = text.match(/[\p{L}-]+/gu) ?? [];
  const found = new Set();
  for (let i = 0; i < words.length; i++) {
    if (!/^\p{Lu}/u.test(words[i])) continue;
    for (let size = Math.min(3, words.length - i); size > 0; size--) {
      const key = fold(words.slice(i, i + size).join(" "));
      const city = places.get(key);
      if (city) {
        const before = fold(words[i - 1] ?? "");
        const after = fold(words[i + size] ?? "");
        // A capitalized word in a headline is often a person, brand or verb.
        if (!/^(in|at|of|near|en|de|v|ve|vo|dans|em|bei|hits|targets|strikes|disrupts|against|na)$/.test(before)
          && !/^(city|hospital|university|school|airport|water|power|police|council|government|union|disability|metro|port|bank|transit|health|public|municipal|confirms|hit|suffers|reports|discloses|nemocnica|nemocnice)$/.test(after)) continue;
        if (/^(most|union|mobile|general|national|central|washington|reading|nice|orange|victoria|york)$/.test(key)) continue;
        found.add(city);
        i += size - 1;
        break;
      }
    }
  }
  if (found.size === 1) return { place: [...found][0], basis: "City mention" };
  if (found.size > 1) return;
  if (matches.length) return { place: matches[0].place, basis: "Organization HQ" };
}

export function mergeReports(previous, articles, now) {
  const reports = new Map(previous.map((r) => [r.url, r]));
  for (const { title, url, date } of articles) {
    const time = Date.parse(date);
    if (!title || !/^https?:\/\//i.test(url) || !URL.canParse(url) || !Number.isFinite(time) || time > now) continue;
    const link = new URL(url);
    link.hash = "";
    for (const key of [...link.searchParams.keys()]) if (key.startsWith("utm_")) link.searchParams.delete(key);
    const headline = fold(title);
    if (reports.has(link.href) || !incident.test(headline) || advisory.test(headline)) continue;
    const location = locate(title);
    if (!location?.place) continue;
    const { place, basis } = location;
    reports.set(link.href, {
      title, url: link.href, date: new Date(time).toISOString(),
      city: `${place.name}, ${place.country}`, coordinates: place.loc.coordinates, basis,
    });
  }
  return [...reports.values()].sort((a, b) => b.date.localeCompare(a.date) || a.url.localeCompare(b.url));
}

const parser = new XMLParser({ parseTagValue: false, processEntities: false });
const clean = (s) => String(s ?? "").replace(/<[^>]*>/g, " ").replace(/&amp;|&#038;/g, "&").replace(/&#821[67];|&apos;/g, "'").replace(/\s+/g, " ").trim();

export function parseNews(xml, { allowEmpty = false } = {}) {
  const channel = parser.parse(xml).rss?.channel;
  const items = channel?.item;
  if (allowEmpty && channel?.title && !items && xml.includes("</rss>")) return [];
  if (!items) throw new Error("Missing RSS items");
  return [items].flat().map((item) => ({
    title: clean(item.title), date: item.pubDate, url: clean(item.link),
  }));
}
