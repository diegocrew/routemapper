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
  ["Muziker", /\bmuziker\w*/, "Bratislava", "SK"],
  ["Fio banka", /\bfio ?bank\w*|\buct\w*\s+(?:vo?|u)\s+fio\b|\bfio\b.*\buct\w*/, "Prague", "CZ"],
  ["USPS", /\busps\b|us postal service/, "Washington, D.C.", "US"],
  ["Eurostar", /\beurostar\b/, "London", "GB"],
  ["HMRC", /\bhmrc\b/, "London", "GB"],
  ["Yazio", /\byazio\b/, "Erfurt", "DE"],
  ["Nestlé", /\bnestle\b/, "Vevey", "CH"],
  ["Queensland Health", /\bqueensland health\b/, "Brisbane", "AU"],
].map(([organization, pattern, name, code]) => ({ organization, pattern, place: cities.find((c) => c.name === name && c.country === code) }));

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
  const organization = matches[0]?.organization;
  if (found.size === 1) return { place: [...found][0], basis: "City mention", organization };
  if (found.size > 1) return;
  if (organization === "Fio banka" && /\bslov(?:ak|ensk)\w*/.test(name)) {
    return { place: places.get("bratislava"), basis: "Slovak branch", organization };
  }
  if (matches.length) return { place: matches[0].place, basis: "Organization HQ", organization };
}

// Keep target names and qualifiers, not the order of a headline or reporting verbs.
const headlineNoise = /^(?:a|an|the|at|in|on|of|by|to|from|after|following|s|is|was|has|been|confirms?|reports?|discloses?|suffers?|affected|targeted|strikes?|hits?|disrupts?|cyber|attacks?|cyberattacks?|cyberangriff|data|breach|incident|hackers?|hacked|ransomware|ddos)$/;

function subjectKey(title, city, organization) {
  if (organization) return organization;
  const words = fold(title).match(/[\p{L}\p{N}]+/gu) ?? [];
  const target = words.filter((word) => !headlineNoise.test(word));
  // A city alone isn't enough evidence that two articles cover the same event.
  const subject = target.length >= 2 && target.join(" ") !== fold(city)
    ? target.sort().join(" ") : words.join(" ");
  return `${city}:${subject}`;
}

function attackKind(title) {
  const text = fold(title);
  if (text.includes("ddos")) return "ddos";
  if (text.includes("ransomware")) return "ransomware";
  if (text.includes("data breach")) return "breach";
}

export function mergeReports(previous, articles, now) {
  // Re-evaluate archived headlines too: a later source can identify the affected branch.
  const reports = new Map();
  for (const report of previous) {
    for (const source of [report, ...(report.additionalSources ?? [])]) reports.set(source.url, source);
  }
  for (const { title, url, date } of articles) {
    const time = Date.parse(date);
    if (!title || !/^https?:\/\//i.test(url) || !URL.canParse(url) || !Number.isFinite(time) || time > now) continue;
    const link = new URL(url);
    link.hash = "";
    for (const key of [...link.searchParams.keys()]) if (key.startsWith("utm_")) link.searchParams.delete(key);
    const headline = fold(title);
    if (reports.has(link.href) || !incident.test(headline) || advisory.test(headline)) continue;
    reports.set(link.href, { title, url: link.href, date: new Date(time).toISOString() });
  }
  const sorted = [...reports.values()].sort((a, b) => b.date.localeCompare(a.date) || a.url.localeCompare(b.url));
  const groups = new Map();
  const incidents = [];
  for (const { title, url, date } of sorted) {
    const location = locate(title);
    if (!location?.place) continue;
    const { place, basis, organization } = location;
    const city = `${place.name}, ${place.country}`;
    const key = subjectKey(title, place.name, organization);
    const kind = attackKind(title);
    const candidates = groups.get(key) ?? [];
    const group = candidates.find((candidate) =>
      Date.parse(candidate.date) - Date.parse(date) <= 48 * 3600000
      && (candidate.city === city || candidate.basis === "Organization HQ" || basis === "Organization HQ")
      && (!kind || !candidate.kind || candidate.kind === kind));
    if (group) {
      group.kind ??= kind;
      group.additionalSources.push({ title, url, date });
      if (group.basis === "Organization HQ" && basis !== group.basis) {
        Object.assign(group, { city, coordinates: place.loc.coordinates, basis });
      }
    } else {
      const report = { title, url, date, city, coordinates: place.loc.coordinates, basis, organization, kind, additionalSources: [] };
      candidates.unshift(report);
      groups.set(key, candidates);
      incidents.push(report);
    }
  }
  return incidents.map(({ kind: _kind, ...report }) => report);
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
