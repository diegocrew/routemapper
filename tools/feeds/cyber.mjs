import cities from "all-the-cities";
import { XMLParser } from "fast-xml-parser";
import { fetchWithRetry } from "../lib/http.mjs";

const fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const places = new Map();
const capitals = new Map();
const regions = new Intl.DisplayNames(["en"], { type: "region" });
for (const city of cities) {
  if (city.featureCode === "PPLC") capitals.set(fold(regions.of(city.country)), city);
  if (city.population < 50000 && city.featureCode !== "PPLC") continue;
  const key = fold(city.name);
  if (key.length < 4) continue;
  places.set(key, places.has(key) ? null : city);
}
for (const [alias, name] of [["us", "united states"], ["uk", "united kingdom"], ["czech republic", "czechia"]]) {
  capitals.set(alias, capitals.get(name));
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
  ["HMRC", /\bhmrc\b|british tax agency/, "London", "GB"],
  ["Yazio", /\byazio\b/, "Erfurt", "DE"],
  ["Nestlé", /\bnestle\b/, "Vevey", "CH"],
  ["Queensland Health", /\bqueensland health\b/, "Brisbane", "AU"],
  ["ORLEN", /\borlen(?:u)?\b/, "Płock", "PL"],
  ["x-bionic sphere", /\bx-bionic sphere\b/, "Šamorín", "SK"],
  ["Shelly", /\bshelly\b/, "Sofia", "BG"],
  ["Fnac Darty", /\bfnac darty\b/, "Ivry-sur-Seine", "FR"],
  ["Ivanti", /\bivanti\b/, "South Jordan", "US"],
  ["Guitar Center", /\bguitar center\b/, "Westlake Village", "US"],
  ["Quest Diagnostics", /\bquest diagnostics\b/, "Secaucus", "US"],
  ["Konami", /\bkonami\b/, "Tokyo", "JP"],
  ["Trend Micro", /\btrend micro\b/, "Tokyo", "JP"],
  ["1Password", /\b1password\b/, "Toronto", "CA"],
  ["Hostelworld", /\bhostelworld\b/, "Dublin", "IE"],
  ["UK Labour Party", /\buk labour party\b/, "London", "GB"],
  ["Alberta government", /\balberta government\b/, "Edmonton", "CA", "Provincial capital"],
  ["US State Department", /\bu\.?s\.? state department\b/, "Washington, D.C.", "US"],
  ["US Justice Department", /\bu\.?s\.? justice department\b/, "Washington, D.C.", "US"],
].map(([organization, pattern, name, code, basis = "Organization HQ"]) => ({
  organization, pattern, basis, place: cities.find((c) => c.name === name && c.country === code),
}));

const incident = /cyber[- ]?attack|ransomware|data breach|cyber incident|hacked|hackers (?:accessed|stole)|ddos|kybernetick\w+ (?:utok|incident)|kyberutok|unik dat|hackeri|ciberataque|cyberattaque|cyberangriff|attacco informatico|ataque cibernetico|cyberatak|кибератак|サイバー攻撃|网络攻击/;
const disruption = /security incident|hackers? (?:hit|breach)|confirms? hack\b|admits? breach|data (?:leaked|stolen)|data theft|breach (?:affects|impacts)|hacknuli|hackli|hacknut|kyberincident|zasah hackerov|hackersk\w+ utok|utok hackerov/;
const advisory = /\b(?:simulation|drill|exercise|prevention|preventiv\w*|precautionary|planned downtime|scheduled maintenance|webinar|how to|could|risk of|prepare for|warns? of|threat of|chrani sa pred|ako sa pripravit|settles?|settlement|indicted|jailed|in other news|weekly roundup)\b/;

function governmentLocation(name, host) {
  if (host === "spravy.stvr.sk" && /\bstat\b/.test(name) && /\bministerstva\b/.test(name)) {
    return { place: capitals.get("slovakia"), organization: "Slovak ministries", basis: "National capital" };
  }
  if (host.endsWith(".hn.cz") && /^(?:vnitro|ministerstvo vnitra)\b/.test(name)) {
    return { place: capitals.get("czechia"), organization: "Czech Ministry of the Interior", basis: "National capital" };
  }
  // Only a named national target, never the publisher or search country.
  const prefix = name.replace(/^.*\b(?:hits?|targets?|against|on|in|disrupts?) /, "").replace(/^the /, "");
  const target = prefix.match(/^([\p{L} .-]+?)(?:['’]s)? (?:government|ministr(?:y|ies)|parliament|state websites?)\b/u);
  const capital = target && capitals.get(target[1]);
  if (capital) return { place: capital, basis: "National capital" };
}

function locate(text, url, subject) {
  const name = fold(text);
  const matches = headquarters.filter(({ pattern, organization }) => pattern.test(name) || organization === subject);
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
        if (/^(most|union|mobile|general|national|central|washington|wyoming|reading|nice|orange|victoria|york)$/.test(key)) continue;
        if (before === "of" && fold(words[i - 2] ?? "") === "mutual") continue;
        found.add(city);
        i += size - 1;
        break;
      }
    }
  }
  const organization = matches[0]?.organization;
  if (found.size === 1) return { place: [...found][0], basis: "City mention", organization };
  if (found.size > 1) return;
  if (["Fio banka", "ORLEN"].includes(organization) && /\bslov(?:ak|ensk)\w*/.test(name)) {
    return { place: places.get("bratislava"), basis: "Slovak branch", organization };
  }
  if (matches.length) return matches[0];
  return governmentLocation(name, new URL(url).hostname);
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

export function mergeReports(previous, articles, now, stats = {}) {
  Object.assign(stats, { invalid: 0, duplicates: 0, filtered: 0, unlocated: 0, mapped: 0, recentUnlocated: 0, recentMapped: 0 });
  // Re-evaluate archived headlines too: a later source can identify the affected branch.
  const reports = new Map();
  for (const report of previous) {
    for (const source of [report, ...(report.additionalSources ?? [])]) reports.set(source.url, source);
  }
  const seen = new Set();
  const candidatesThisRun = new Set();
  for (const { title, url, date, summary = "" } of articles) {
    const time = Date.parse(date);
    if (!title || !/^https?:\/\//i.test(url) || !URL.canParse(url) || !Number.isFinite(time) || time > now) {
      stats.invalid++;
      continue;
    }
    const link = new URL(url);
    link.hash = "";
    for (const key of [...link.searchParams.keys()]) if (key.startsWith("utm_")) link.searchParams.delete(key);
    if (seen.has(link.href)) {
      stats.duplicates++;
      continue;
    }
    seen.add(link.href);
    const headline = fold(title);
    const excerpt = fold(summary.slice(0, 350));
    const related = /(?:napaden|outage|offline|down|disrupt|utok|vypad|nedostup|odstav|zatvor|hack|breach|incident)/.test(headline);
    if (advisory.test(headline) || (!incident.test(headline) && !disruption.test(headline)
      && !(related && incident.test(excerpt) && !advisory.test(excerpt)))) {
      stats.filtered++;
      continue;
    }
    // Retain the matching entity, not the publisher's excerpt, for future regrouping.
    const subjects = headquarters.filter(({ pattern }) => pattern.test(excerpt));
    const subject = subjects.length === 1 && !headquarters.some(({ pattern }) => pattern.test(headline))
      ? subjects[0].organization : undefined;
    candidatesThisRun.add(link.href);
    if (!reports.has(link.href)) reports.set(link.href, { title, url: link.href, date: new Date(time).toISOString(), subject });
  }
  const sorted = [...reports.values()].sort((a, b) => b.date.localeCompare(a.date) || a.url.localeCompare(b.url));
  const groups = new Map();
  const incidents = [];
  for (const { title, url, date, subject } of sorted) {
    const location = locate(title, url, subject);
    if (candidatesThisRun.has(url)) {
      if (location?.place) stats.mapped++;
      else stats.unlocated++;
      if (Date.parse(date) >= now - 7 * 86400000) {
        if (location?.place) stats.recentMapped++;
        else stats.recentUnlocated++;
      }
    }
    if (!location?.place) continue;
    const { place, basis, organization } = location;
    const city = `${place.name}, ${place.country}`;
    const key = subjectKey(title, place.name, organization);
    const kind = attackKind(title);
    const candidates = groups.get(key) ?? [];
    const group = candidates.find((candidate) =>
      Date.parse(candidate.date) - Date.parse(date) <= (organization ? 72 : 48) * 3600000
      && (candidate.city === city || candidate.basis === "Organization HQ" || basis === "Organization HQ")
      && (!kind || !candidate.kind || candidate.kind === kind));
    if (group) {
      group.kind ??= kind;
      group.additionalSources.push({ title, url, date, subject });
      if (group.basis === "Organization HQ" && basis !== group.basis) {
        Object.assign(group, { city, coordinates: place.loc.coordinates, basis });
      }
    } else {
      const report = { title, url, date, subject, city, coordinates: place.loc.coordinates, basis, organization, kind, additionalSources: [] };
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
    summary: clean(item.description).replace(/&lt;.*?&gt;/g, " ").slice(0, 350),
  }));
}

export async function fetchNews(url, options) {
  const response = await fetchWithRetry(url, options);
  const charset = response.headers.get("content-type")?.match(/charset=["']?([\w-]+)/i)?.[1];
  const xml = new TextDecoder(charset).decode(await response.arrayBuffer());
  return parseNews(xml, options);
}
