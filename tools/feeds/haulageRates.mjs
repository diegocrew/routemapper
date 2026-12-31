/**
 * Diesel and exchange rates for PHORA, keyless. Diesel is the European
 * Commission's Weekly Oil Bulletin: average pump prices by country, in euros
 * with taxes. Hauliers reclaim VAT but not (all) excise, so the bulletin's own
 * VAT rates are taken off and excise stays in. Reuse is allowed with credit.
 */
import { fetchText, fetchWithRetry } from "../lib/http.mjs";
import { readSheet } from "../lib/xlsx.mjs";

const SITE = "https://energy.ec.europa.eu";
const PAGE = `${SITE}/data-and-analysis/weekly-oil-bulletin_en`;
const ECB = "https://data-api.ecb.europa.eu/service/data/EXR/D.CZK+PLN.EUR.SP00.A?lastNObservations=1&format=csvdata&detail=dataonly";
const COUNTRIES = { SK: "Slovakia", CZ: "Czechia", PL: "Poland" };

/** The files' ids and names change with every issue, so they are found on the page. */
export function findWorkbooks(html) {
  const links = [...html.matchAll(/href="([^"]*\/document\/download\/[^"]*\.xlsx)"/g)].map((m) => m[1].replaceAll("&amp;", "&"));
  const find = (pattern, what) => {
    const link = links.find((l) => pattern.test(decodeURIComponent(l)));
    if (!link) throw new Error(`no ${what} workbook on the oil bulletin page`);
    return new URL(link, SITE).href;
  };
  return { prices: find(/prices[ _]with[ _]taxes/i, "prices with taxes"), taxes: find(/duties[ _]and[ _]taxes/i, "duties and taxes") };
}

const dieselColumn = (rows) => {
  for (const row of rows) {
    const column = Object.keys(row).find((c) => /automotive gas oil/i.test(String(row[c])));
    if (column) return column;
  }
  throw new Error("no diesel column in the oil bulletin");
};

/** Euros a litre without VAT, by country code. */
export function dieselPrices(priceRows, taxRows) {
  if (!priceRows.some((row) => row.A === "in EUR")) throw new Error("oil bulletin prices are not in euros");
  const observedAt = priceRows.map((row) => row.A).find((a) => /^\d{4}-\d{2}-\d{2}$/.test(String(a)));
  if (!observedAt) throw new Error("no date in the oil bulletin");
  const [price, vat] = [dieselColumn(priceRows), dieselColumn(taxRows)];
  return Object.entries(COUNTRIES).map(([country, name]) => {
    const perLitre = priceRows.find((row) => row.A === name)?.[price] / 1000;
    const rate = taxRows.find((row) => String(row.A).startsWith(`${country}_`))?.[vat];
    if (!(perLitre > 0.3 && perLitre < 5)) throw new Error(`implausible diesel price for ${name}: ${perLitre}`);
    if (!(rate >= 0 && rate < 40)) throw new Error(`implausible VAT rate for ${name}: ${rate}`);
    return { country, eurPerLitre: Number((perLitre / (1 + rate / 100)).toFixed(4)), vatPercent: rate, observedAt };
  });
}

export function parseRates(csv) {
  const [header, ...rows] = csv.trim().split(/\r?\n/).map((line) => line.split(","));
  const at = (name) => header.indexOf(name);
  const found = rows.map((row) => ({ currency: row[at("CURRENCY")], value: Number(row[at("OBS_VALUE")]), date: row[at("TIME_PERIOD")] }));
  const perEur = {};
  for (const currency of ["CZK", "PLN"]) {
    const value = found.find((f) => f.currency === currency)?.value;
    if (!(value > 0)) throw new Error(`no ${currency} rate in the ECB response`);
    perEur[currency] = value;
  }
  if (new Set(found.map((f) => f.date)).size !== 1) throw new Error("ECB rates are from different days");
  return { perEur, observedAt: found[0].date, source: "ECB" };
}

const bytes = async (url) => Buffer.from(await (await fetchWithRetry(url)).arrayBuffer());

/** A source that fails keeps its last values and their date, which the app shows. */
export async function fetchHaulageRates(previous) {
  const keep = async (label, load, old) => {
    try {
      return await load();
    } catch (error) {
      console.error(`${label} unavailable: ${error.message}`);
      if (!old) throw error;
      return old;
    }
  };
  const [diesel, rates] = await Promise.all([
    keep("EU diesel prices", async () => {
      const links = findWorkbooks(await fetchText(PAGE));
      const [prices, taxes] = await Promise.all([bytes(links.prices), bytes(links.taxes)]);
      return dieselPrices(readSheet(prices), readSheet(taxes));
    }, previous?.diesel),
    keep("ECB rates", async () => parseRates(await fetchText(ECB)), previous?.rates),
  ]);
  return { diesel, rates };
}
