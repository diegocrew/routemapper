import { XMLParser } from "fast-xml-parser";
import { fetchJson, fetchText } from "../lib/http.mjs";
import { unzip } from "../lib/xlsx.mjs";
import { HAZARD_TERMS, navigationZone, parsePositions } from "./nga.mjs";

const DAY = 86400000;
const xml = new XMLParser({ removeNSPrefix: true, parseTagValue: false, processEntities: false });
const plain = (html) => html.replace(/<[^>]+>|&#x[AD];|&nbsp;/gi, " ").replace(/\s+/g, " ").trim();

function dtg(text) {
  const match = /(\d\d)(\d\d)(\d\d) UTC ([A-Z]{3}) (?:20)?(\d\d)\b/i.exec(text);
  if (!match) throw new Error("Missing UTC issue time");
  const [, day, hour, minute, month, year] = match;
  const date = new Date(`${day} ${month} 20${year} ${hour}:${minute} UTC`);
  if (date.getUTCDate() !== Number(day)) throw new Error("Invalid UTC issue time");
  return date.toISOString();
}

function checkIssue(at, now, maxDays) {
  const age = now - Date.parse(at);
  if (!(age >= -DAY && age < maxDays * DAY)) throw new Error(`Stale or invalid in-force list: ${at}`);
}

function textWarnings(id, records, now) {
  if (!records.length) throw new Error(`No recognisable ${id} warnings`);
  const zones = new Map();
  const failures = [];
  const advisories = [];
  for (const { ref, issued, text, category, area } of records) {
    if (/WARNINGS IN\s*FORCE|RIGLIST|WEEKLY GROUP/i.test(text)) continue;
    const kind = category ?? HAZARD_TERMS.exec(text)?.[0];
    if (!kind) continue;
    const key = `${id}_${ref.toLowerCase().replace(/\W+/g, "_")}`;
    const end = /CANCEL THIS (?:MESSAGE|WARNING) (?:AT )?(\d{6} UTC [a-z]{3} (?:20)?\d\d)\b/i.exec(text);
    const until = end && dtg(end[1]);
    if (until && Date.parse(until) <= now) continue;
    const zone = navigationZone(key, `${ref} — ${kind.toLowerCase()}`, issued, parsePositions(text), until ?? undefined);
    if (zone) zones.set(key, zone);
    else if (area) advisories.push({ id: key, area, label: `${ref} — ${kind.toLowerCase()}`, issued });
    else failures.push({ prefix: key, error: `${ref}: no compact, usable position` });
  }
  return { zones: [...zones.values()], failures, received: records.length, advisories };
}

export function parseUkho(html, now = Date.now()) {
  const asOf = /in force at:\s*(\d{6} UTC \w{3} \d{2})/i.exec(html);
  checkIssue(dtg(asOf?.[1] ?? ""), now, 8);
  const records = [...html.matchAll(/<div class="warning-detail">([\s\S]*?)<\/section>/gi)].map(([, block]) => {
    const field = (name) => plain(new RegExp(`class="warning-${name}">([\\s\\S]*?)<\\/`, "i").exec(block)?.[1] ?? "");
    const ref = field("reference");
    const text = field("description");
    if (!/^(NAVAREA I|WZ) \d+\/\d{2}$/.test(ref) || !text) throw new Error("Incomplete UKHO warning");
    return { ref, issued: dtg(field("date-time")), text };
  });
  return textWarnings("ukho", records, now);
}

export function parseNorway(html, now = Date.now()) {
  const records = plain(html).split("Number: ").slice(1).map((block) => {
    const match = /^(\d+\/\d\d) Date: (.*?) Warning: (.+)/i.exec(block);
    if (!match) throw new Error("Incomplete Kystverket warning");
    return { ref: `NAVAREA XIX ${match[1]}`, issued: dtg(match[2]), text: match[3] };
  });
  checkIssue(records.map((r) => r.issued).sort().at(-1), now, 10);
  return textWarnings("kyst", records, now);
}

export function parseSpain(body, now = Date.now()) {
  const index = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "", parseTagValue: false, processEntities: false }).parse(body)?.relacion;
  const [day, month, year] = String(index?.fecha).split("/");
  checkIssue(`${year}-${month}-${day}`, now, 8);
  const records = [index.navarea ?? []].flat().map((r) => {
    if (!r.id_nav || !Number.isFinite(Date.parse(r.fecha_emi)) || !r["#text"]) throw new Error("Incomplete Spanish warning");
    const subject = String(r.asunto).normalize("NFD").replace(/\p{M}/gu, "");
    const category = [
      [/MINAS A LA DERIVA/i, "possible drifting mines"], [/MINAS|MINADA/i, "mine danger"],
      [/RIESGO DE GUERRA/i, "war risk"], [/SISMIC/i, "seismic survey"], [/CABLE/i, "cable operations"],
      [/TIRO|FUEGO REAL/i, "firing exercise"], [/ZONA PROHIBIDA/i, "prohibited area"],
      [/CIERRE/i, "access restriction"], [/PUERTOS UCRANIANOS/i, "Ukrainian port access instructions"],
    ].find(([pattern]) => pattern.test(subject))?.[1];
    return { ref: `NAVAREA III ${r.id_nav}/${r.fecha_emi.slice(2, 4)}`, issued: new Date(r.fecha_emi).toISOString(),
      category, area: r.loca === "MAR NEGRO" ? "black_sea" : undefined, text: plain(`${r.asunto} ${r["#text"]}`) };
  });
  return textWarnings("ihm", records, now);
}

export function parseCanada(pages, now = Date.now()) {
  const records = new Map();
  const summaries = new Map();
  for (const page of pages) {
    for (const [, table] of page.matchAll(/<table[^>]+class="navarea-text-style">([\s\S]*?)<\/table>/gi)) {
      const match = /^(NAVAREA (XVIII?) \d+\/\d{4}) (.+)$/.exec(plain(table));
      if (!match) throw new Error("Unrecognised Canadian warning");
      const [, ref, area, text] = match;
      const stamp = /WARNINGS IN FORCE AT (\d{6} UTC [a-z]{3} \d\d)/i.exec(text);
      if (stamp) summaries.set(area, dtg(stamp[1]));
      records.set(ref, { ref, area, text });
    }
  }
  for (const area of ["XVII", "XVIII"]) checkIssue(summaries.get(area), now, 10);
  // The search list timestamps the weekly confirmation, not individual original issues.
  const result = textWarnings("ccg", [...records.values()].map((r) => ({
    ...r, issued: summaries.get(r.area), category: /\bshoals?\b/i.test(r.text) ? "shoal" : undefined,
  })), now);
  const expected = Number(/from ([\d,]+) total results/i.exec(pages[0])?.[1]?.replaceAll(",", ""));
  if (expected !== records.size) throw new Error(`Incomplete Canadian list: ${records.size} of ${expected}`);
  return result;
}

async function fetchCanada() {
  const url = "https://nis.ccg-gcc.gc.ca/public/rest/messages/en/search-navareas?maxHits=50&page=";
  const first = await fetchText(`${url}1`);
  const total = Number(/from ([\d,]+) total results/i.exec(first)?.[1]?.replaceAll(",", ""));
  if (!(total > 0 && total <= 500)) throw new Error("Invalid Canadian warning count");
  const pages = [first];
  for (let i = 2; i <= Math.ceil(total / 50); i++) pages.push(await fetchText(`${url}${i}`));
  return parseCanada(pages);
}

export function parseS124(gml, id, now = Date.now()) {
  const members = xml.parse(gml)?.Dataset?.members;
  const preamble = members?.NavwarnPreamble;
  const series = preamble?.messageSeriesIdentifier;
  if (!series?.nameOfSeries || !/^\d+$/.test(series.warningNumber) || !/^20\d\d$/.test(series.year)
    || !Number.isFinite(Date.parse(preamble.publicationTime))) throw new Error("Invalid S-124 preamble");
  const until = preamble.cancellationDate;
  if (until && !Number.isFinite(Date.parse(until))) throw new Error("Invalid S-124 cancellation");
  if (until && Date.parse(until) <= now) return null;
  if (["Rig List", "In-Force Bulletin"].includes(preamble.navwarnTypeGeneral)) return null;
  const parts = [members.NavwarnPart ?? []].flat();
  if (!parts.length) throw new Error("Missing S-124 warning part");
  const details = parts.flatMap((p) => [p.warningInformation ?? []].flat().map((i) => i.navwarnTypeDetails)).filter(Boolean);
  const kind = details.find((d) => HAZARD_TERMS.test(d) || /harbour|seismic|pipe operations/i.test(d))
    ?? HAZARD_TERMS.exec(preamble.navwarnTypeGeneral)?.[0];
  if (!kind) return null;
  // PING uses EPSG:4326 (latitude first). Do not guess axes for other CRSs.
  const points = [];
  if (!/srsName="[^"]*EPSG[^"]*4326"/i.test(gml)) throw new Error("Unsupported S-124 CRS");
  for (const [, raw] of gml.matchAll(/<gml:pos(?:List)?\b[^>]*>([^<]+)</g)) {
    const values = raw.trim().split(/\s+/).map(Number);
    if (values.length % 2 || values.length > 20000) throw new Error("Malformed S-124 positions");
    for (let i = 0; i < values.length; i += 2) points.push({ lat: values[i], lon: values[i + 1] });
  }
  const key = `${id}_${series.year}_${Number(series.warningNumber)}`;
  const label = `${series.nameOfSeries} ${series.warningNumber}/${series.year.slice(2)} — ${kind}`;
  const zone = navigationZone(key, label, preamble.publicationTime, points, until);
  if (!zone) throw new Error(`${key}: no compact, usable geometry`);
  return zone;
}

export async function frenchSeries(id, service) {
  const data = await fetchJson(`https://services.ping-info-nautique.fr/secom/${service}_en/v1/object`);
  const items = data.dataResponseObject;
  const total = data.pagination?.totalItems;
  if (!Array.isArray(items) || !Number.isInteger(total) || total < items.length || (total && !items.length)) {
    throw new Error("Invalid SHOM response");
  }
  const zones = new Map();
  const failures = [];
  if (total > items.length || data.responseText) failures.push({ prefix: `${id}_`, error: `SHOM delivered ${items.length}/${total} records; incomplete exchange` });
  let parsed = 0;
  for (const item of items) {
    try {
      const files = unzip(Buffer.from(item.data, "base64"));
      const dataset = [...files].find(([path]) => path.endsWith(".gml"));
      if (!dataset) throw new Error("Missing S-124 dataset");
      const zone = parseS124(dataset[1](), id);
      parsed++;
      if (zone) zones.set(zone.id, zone);
    } catch (error) {
      failures.push({ prefix: `${id}_`, error: error.message });
    }
  }
  if (items.length && !parsed) throw new Error(failures.at(-1).error);
  return { zones: [...zones.values()], failures, received: items.length };
}

export const NAV_SOURCES = [
  ["ukho", "UKHO · I and UK coast", "ukho_", async () => parseUkho(await fetchText("https://msi.admiralty.co.uk/RadioNavigationalWarnings"))],
  ["shom", "SHOM · II", "shom_", () => frenchSeries("shom", "navarea_ii")],
  ["brest", "SHOM · Brest coast", "brest_", () => frenchSeries("brest", "avurnav_brest")],
  ["cherbourg", "SHOM · Cherbourg coast", "cherbourg_", () => frenchSeries("cherbourg", "avurnav_cherbourg")],
  ["toulon", "SHOM · Toulon coast", "toulon_", () => frenchSeries("toulon", "avurnav_toulon")],
  ["martinique", "SHOM · French Antilles coast", "martinique_", () => frenchSeries("martinique", "avurnav_fort_de_france")],
  ["cayenne", "SHOM · French Guiana coast", "cayenne_", () => frenchSeries("cayenne", "avurnav_cayenne")],
  ["ihm", "IHM · III", "ihm_", async () => parseSpain(await fetchText("https://armada.defensa.gob.es/ihm/XML/Index_navareas_esp.xml"))],
  ["ccg", "Canadian Coast Guard · XVII/XVIII", "ccg_", fetchCanada],
  ["kyst", "Kystverket · XIX", "kyst_", async () => parseNorway(await fetchText("https://kyvreports.kystverket.no/NavcoReport/navareaxixvarsler.aspx"))],
];

/** A retransmission has the same area, year and serial, not necessarily the same text. */
function identity(zone) {
  const nga = /^navwarn_([ivx]+)_(\d{4})_(\d+)$/i.exec(zone.id);
  const native = /^NAVAREA ([IVX]+) (\d+)\/(\d{2}|\d{4})\b/i.exec(zone.label);
  if (nga) return `${nga[1].toUpperCase()}:${nga[2]}:${Number(nga[3])}`;
  if (native) return `${native[1].toUpperCase()}:20${native[3].slice(-2)}:${Number(native[2])}`;
  return zone.id;
}

export function mergeNavigation(zones, now) {
  const chosen = new Map();
  for (const z of zones) {
    if (z.hazardKind !== "navwarning") continue;
    const key = identity(z);
    const old = chosen.get(key);
    if (!old || Date.parse(old.activeUntil) <= now || (old.id.startsWith("navwarn_") && !z.id.startsWith("navwarn_"))) chosen.set(key, z);
  }
  return zones.filter((z) => z.hazardKind !== "navwarning" || chosen.get(identity(z)) === z);
}
