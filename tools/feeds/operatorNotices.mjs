import { XMLParser } from "fast-xml-parser";
import { fetchText } from "../lib/http.mjs";
import { DAY, name } from "./signals.mjs";

export const SOURCES = [
  { name: "Rotterdam PIN", owner: "Port of Rotterdam", url: "https://pin.portofrotterdam.com/rss.xml", facility: "rotterdam", hours: 24 },
  { name: "Rotterdam NL", owner: "Port of Rotterdam", url: "https://www.portofrotterdam.com/nl/rss.xml" },
  { name: "Dutch Customs", url: "https://nh.douane.nl/status-berichten/feed/", hours: 24 },
  { name: "ProRail", url: "https://www.prorail.nl/nieuws", mode: "rail", format: "rail" },
  { name: "FNV Rail", url: "https://www.fnv.nl/cao-sector/vervoer/spoor/cao-prorail/nieuws-prorail", mode: "rail", format: "union" },
  { name: "Network Rail", url: "https://www.networkrailmediacentre.co.uk/feed/rss", mode: "rail" },
  { name: "Unifeeder", url: "https://www.unifeeder.com/news-and-insights/rss.xml" },
  { name: "Maersk", url: "https://www.maersk.com/news", format: "carrier" },
];
const strip = (s) => String(s ?? "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
const months = "januari februari maart april mei juni juli augustus september oktober november december".split(" ");
const facilities = [
  ["suez_canal", /\bsuez(?:kanaal| canal)?\b/i], ["cape_of_good_hope", /cape of good hope|kaap de goede hoop/i],
  ["bab_el_mandeb", /bab.el.mand[ae]b/i], ["rotterdam", /rotterdam|europoort|maasvlakte/i],
  ["antwerp", /antwerp/i], ["hamburg", /hamburg/i], ["shanghai", /shanghai/i], ["singapore", /singapore/i],
  ["felixstowe", /felixstowe/i], ["amsterdam", /amsterdam/i],
];
const categories = [
  ["booking suspension", /suspend\w* (?:all )?bookings|booking (?:stop|suspension)|boekingsstop/i],
  ["service omission", /blank sailings?|blanking|port omission|omit(?:ting)? (?:the )?port|afvaart\w* geannuleerd/i],
  ["surcharge", /surcharge|toeslag/i],
  ["delivery guarantee", /(?:withdraw|suspend).*guarantee|guarantee.*(?:withdraw|suspend)/i],
  ["industrial action", /strike|industrial action|stakings?\w*|werkonderbreking/i],
  ["terminal hours", /gate hours|openingstijden|shorter hours|reduced hours/i],
  ["capacity restriction", /capacity arrangement|amended pilot service|capaciteitsbeperk/i],
  ["service disruption", /disruption|closure|stremming|afsluiting|buitendienst|gestremd|geblokkeerd|verstoringen?|storing\b/i],
];
const xml = new XMLParser({ parseTagValue: false, processEntities: { enabled: true, maxTotalExpansions: 10000 } });

export function entries(source, text) {
  let items;
  if (source.format === "union") {
    items = [...text.matchAll(/href="(\/nieuwsbericht\/[^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map(([, url, html]) => {
      const [, d, m, y] = html.match(/>(\d\d)-(\d\d)-(\d{4})</) ?? [];
      return { url, title: strip(html.match(/<h3[^>]*>(.*?)<\/h3>/s)?.[1]), date: `${y}-${m}-${d}` };
    });
  } else if (source.format === "rail") {
    items = [...text.matchAll(/href="(\/nieuws\/[^"]+)">[^]*?<span class="content">([^<]+)<\/span>[^]*?<\/h3>\s*<p>(\d+) (\w+) (\d{4})<\/p>/g)]
      .map(([, url, title, d, m, y]) => ({ url, title, date: `${y}-${String(months.indexOf(m) + 1).padStart(2, "0")}-${d.padStart(2, "0")}` }));
  } else if (source.format === "carrier") {
    items = [...text.matchAll(/href="(\/news\/articles\/(\d{4}\/\d\d\/\d\d)\/([\w-]+))"/g)]
      .map(([, url, date, slug]) => ({ url, title: slug.replaceAll("-", " "), date: date.replaceAll("/", "-") }));
  } else {
    const rss = xml.parse(text)?.rss?.channel?.item ?? [];
    items = [rss].flat().map((r) => ({ title: strip(r.title), url: r.link, date: r.pubDate, body: strip(r.description) }));
  }
  const valid = items.filter((r) => r.title && r.url && Number.isFinite(Date.parse(r.date)));
  if (!valid.length) throw new Error("No dated operator notices parsed");
  return [...new Map(valid.map((r) => [r.url, r])).values()];
}

export function extractNotice(source, item) {
  const url = new URL(item.url, source.url);
  if (url.protocol !== "https:") return [];
  url.hash = "";
  url.search = "";
  const publishedAt = new Date(item.date).toISOString();
  const { title } = item;
  const text = `${title} ${item.body ?? ""}`;
  const customs = source.name === "Dutch Customs";
  const kind = customs ? "customs systems" : categories.find(([, re]) => re.test(title))?.[0];
  if (!kind || /\b(?:no disruption|no strike|geen staking|exercise|oefening|averted)\b/i.test(title)) return [];
  const restored = /de-?activate|weer\) beschikbaar|hersteld|opgeheven|afgelast|cancelled strike|strike called off|resumed|lifted|resolved|surcharge removal/i.test(title);
  if (customs && !restored && !/niet beschikbaar|beperkt beschikbaar|storing|onderhoud/i.test(title)) return [];
  const service = customs ? (/\bNCTS\b/i.test(title) ? "transit" : /ICS2/i.test(title) ? "entry declarations"
    : /tarief/i.test(title) ? "tariff information" : /mijn douane/i.test(title) ? "customer portal" : null)
    : /boluda/i.test(title) ? "Boluda tugboats" : /pilot service/i.test(title) ? "pilot service" :
      /rozenburg/i.test(title) ? "Rozenburg Lock" : "";
  if (service === null) return [];
  const direct = facilities.filter(([, re]) => re.test(title));
  const locations = direct.length ? direct : facilities.filter(([, re]) => re.test(text));
  const targets = source.facility ? [source.facility] : customs ? ["rotterdam", "amsterdam"]
    : locations.map(([key]) => key);
  if (!targets.length && source.format === "union" && /prorail|db cargo/i.test(title)) targets.push("rotterdam", "amsterdam");
  const effective = text.match(/(?:effective(?: from)?|starting|vanaf|per)\s+(?:\w+\s+)?(\d{4}-\d\d-\d\d|\d\d-\d\d-\d{4}|\d{1,2} [a-z]+ \d{4})/i)?.[1];
  const date = effective?.replace(/^(\d\d)-(\d\d)-(\d{4})$/, "$3-$2-$1")
    .replace(/^(\d{1,2}) (\w+) (\d{4})$/, (original, d, m, y) => {
      const month = months.indexOf(m.toLowerCase()) + 1;
      return month ? `${y}-${String(month).padStart(2, "0")}-${d.padStart(2, "0")}` : original;
    });
  const cargo = /dangerous goods|hazardous|gevaarlijke stoffen/i.test(text) ? "dangerous goods" :
    /reefer/i.test(text) ? "refrigerated" : /container/i.test(text) ? "containers" : "unspecified";
  const inbound = /\b(import|inbound|invoer)\b/i.test(text);
  const outbound = /\b(export|outbound|uitvoer)\b/i.test(text);
  const direction = inbound && outbound ? "both mentioned" : inbound ? "inbound" : outbound ? "outbound" : "unspecified";
  const seasonal = /lunar new year|seasonal|feestdagen|holiday/i.test(text);
  return targets.map((key) => ({
    source: source.owner ?? source.name, key, target: ["suez_canal", "cape_of_good_hope", "bab_el_mandeb"].includes(key) ? "zone" : "node",
    mode: source.mode ?? "sea", metric: "notice", kind, service, restored, url: url.href, publishedAt, cargo, direction, seasonal,
    effective: date && Number.isFinite(Date.parse(date)) ? new Date(date).toISOString().slice(0, 10) : null,
    expires: new Date(Date.parse(publishedAt) + (source.hours ?? 168) * 3600000).toISOString(),
    national: customs || (!locations.length && source.format === "union"),
  }));
}

export async function collectNotices(source) {
  const load = (url) => fetchText(url, { attempts: 1, timeoutMs: 15000 });
  const items = entries(source, await load(source.url));
  const findings = [];
  for (const item of items) {
    if (Date.parse(item.date) < Date.now() - 30 * DAY) continue;
    if (source.format === "carrier" && categories.some(([, re]) => re.test(item.title))) {
      const article = await load(new URL(item.url, source.url).href);
      item.body = [...article.matchAll(/<p\b[^>]*>(.*?)<\/p>/gs)].map((m) => strip(m[1])).join(" ");
    }
    findings.push(...extractNotice(source, item));
  }
  return findings;
}

export function noticeWarnings(records, now) {
  const groups = new Map();
  for (const r of records) {
    const f = r.facts;
    if (f.metric !== "notice" || Date.parse(f.publishedAt) > now || Date.parse(f.expires) <= now) continue;
    const id = [f.key, f.mode, f.kind, f.service, f.cargo, f.direction].join("|");
    if (!groups.has(id)) groups.set(id, new Map());
    const group = groups.get(id);
    if (!group.has(f.source) || group.get(f.source).facts.publishedAt < f.publishedAt) group.set(f.source, r);
  }
  const warnings = [];
  for (const [id, group] of groups) {
    const ordered = [...group.values()].sort((a, b) => b.facts.publishedAt.localeCompare(a.facts.publishedAt));
    const rows = ordered.filter((row, i) => ordered.findIndex((r) => r.facts.url === row.facts.url) === i);
    const active = rows.filter((r) => !r.facts.restored);
    if (!active.length) continue;
    const f = active[0].facts;
    warnings.push({
      key: f.key, target: f.target, mode: f.mode, kind: `notice:${id}`, at: f.publishedAt, until: f.expires, effective: f.effective,
      label: `${name(f.key)}: ${f.kind}${f.service ? ` (${f.service})` : ""}${f.national ? " · national advisory" : ""}`,
      evidence: rows.map(({ facts, collectedAt }) => ({
        source: facts.source, url: facts.url, at: facts.publishedAt, collectedAt,
        detail: `${facts.restored ? "Service restoration reported" : facts.kind}. Cargo: ${facts.cargo}; direction: ${facts.direction}; effective date: ${facts.effective ?? "unspecified"}.`,
      })),
      alternative: f.seasonal ? "The operator mentions seasonal scheduling; reduced demand may explain the change."
        : f.kind === "surcharge" ? "Fuel or currency changes can move prices without capacity loss."
          : "May affect only one service or shift; this is not evidence of a facility-wide closure.",
      next: "Verify the effective period and your shipment with the operator.",
    });
  }
  return warnings;
}
