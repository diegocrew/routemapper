/**
 * What freight and fuel cost this week, so the per-km rates in
 * costs.config.json can follow the market instead of standing still.
 *
 * CCFI (Shanghai Shipping Exchange): containerised freight out of China across
 *   contract and spot cargo. Chosen to drive the sea rate over SCFI, which is
 *   spot only and swings several times harder than what most cargo pays.
 * EIA: US on-highway diesel (weekly) and Gulf Coast jet fuel spot (daily), both
 *   public domain. One country's price stands in for the world's, which is fair
 *   for the *movement* this is used for and wrong for the level. Published in
 *   dollars per gallon, stored in euros per litre.
 * ECB: the daily euro reference rate, for that conversion and because container
 *   freight is sold in dollars, so a stronger dollar raises its price in euros.
 *
 * The Baltic Dry Index is deliberately absent: it is licensed, and prices bulk
 * carriers rather than the containers this app's cost unit is based on.
 */
import { fetchJson, fetchText } from "../lib/http.mjs";

const SSE = "https://en.sse.net.cn/currentIndex?indexName=";
const EIA = "https://www.eia.gov/dnav/pet/hist/LeafHandler.ashx?n=PET";
const ECB = "https://data-api.ecb.europa.eu/service/data/EXR/D.USD.EUR.SP00.A?lastNObservations=1&format=csvdata&detail=dataonly";
const LITRES_PER_GALLON = 3.785411784;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const cellsOf = (row) =>
  [...row.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map(([, cell]) =>
    cell.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").trim(),
  );
const rowsOf = (html) => html.split(/<tr[^>]*>/i).map(cellsOf);
const utcDay = (year, month, day) => new Date(Date.UTC(year, month, day)).toISOString().slice(0, 10);

/** Weekly tables: a `2026-Dec` row of alternating date and value cells. */
export function parseEiaWeekly(html) {
  let latest = null;
  for (const [head, ...cells] of rowsOf(html)) {
    const month = /^(\d{4})-([A-Z][a-z]{2})$/.exec(head ?? "");
    if (!month) continue;
    for (let i = 0; i + 1 < cells.length; i += 2) {
      const day = /^(\d{2})\/(\d{2})$/.exec(cells[i]);
      const value = Number.parseFloat(cells[i + 1]);
      if (day && value > 0) latest = { value, observedAt: utcDay(Number(month[1]), Number(day[1]) - 1, Number(day[2])) };
    }
  }
  if (!latest) throw new Error("no prices in the EIA weekly table");
  return latest;
}

/** Daily tables: a `2026 Dec-14 to Dec-18` row of Monday-to-Friday cells, blank for holidays and days to come. */
export function parseEiaDaily(html) {
  let latest = null;
  for (const [head, ...cells] of rowsOf(html)) {
    const week = /^(\d{4}) ([A-Z][a-z]{2})-\s*(\d{1,2}) to/.exec(head ?? "");
    if (!week) continue;
    cells.slice(0, 5).forEach((cell, i) => {
      const value = Number.parseFloat(cell);
      if (value > 0) latest = { value, observedAt: utcDay(Number(week[1]), MONTHS.indexOf(week[2]), Number(week[3]) + i) };
    });
  }
  if (!latest) throw new Error("no prices in the EIA daily table");
  return latest;
}

/** Dollars per euro. */
export function parseEcb(csv) {
  const [header, ...rows] = csv.trim().split(/\r?\n/).map((line) => line.split(","));
  const latest = rows.at(-1);
  const value = Number(latest?.[header.indexOf("OBS_VALUE")]);
  if (!(value > 0)) throw new Error("no rate in the ECB response");
  return { value, observedAt: latest[header.indexOf("TIME_PERIOD")] };
}

export const eurPerLitre = (usdPerGallon, usdPerEur) =>
  Number((usdPerGallon / LITRES_PER_GALLON / usdPerEur).toFixed(3));

export function parseSse(body) {
  const composite = body?.data?.lineDataList?.find((l) => /comp(osite|rehensive) index/i.test(l.properties.lineName_EN));
  if (!(composite?.currentContent > 0)) throw new Error("no composite value in the SSE response");
  return { value: composite.currentContent, observedAt: body.data.currentDate };
}

const FX = {
  id: "eurusd", label: "US dollars per euro", unit: "$/€", source: "ECB",
  load: async () => parseEcb(await fetchText(ECB)),
};

const fuel = async (url, parse, usdPerEur) => {
  if (!usdPerEur) throw new Error("no exchange rate to convert it with");
  const price = parse(await fetchText(url));
  return { ...price, value: eurPerLitre(price.value, usdPerEur) };
};

const SERIES = [
  {
    id: "ccfi", label: "Container freight (CCFI)", unit: "points", source: "Shanghai Shipping Exchange",
    load: async () => parseSse(await fetchJson(`${SSE}ccfi`)),
  },
  {
    id: "diesel", label: "Diesel, US retail", unit: "€/L", source: "US EIA",
    load: (usdPerEur) => fuel(`${EIA}&s=EMD_EPD2D_PTE_NUS_DPG&f=W`, parseEiaWeekly, usdPerEur),
  },
  {
    id: "jet", label: "Jet fuel, US Gulf", unit: "€/L", source: "US EIA",
    load: (usdPerEur) => fuel(`${EIA}&s=EER_EPJK_PF4_RGC_DPG&f=D`, parseEiaDaily, usdPerEur),
  },
];

/** A series that fails keeps its last value and date; the engine stops using it once that date is too old. */
export async function fetchMarketSeries(previous = []) {
  const refresh = async ({ load, ...meta }, usdPerEur) => {
    try {
      return { ...meta, ...(await load(usdPerEur)) };
    } catch (error) {
      console.error(`${meta.label} unavailable: ${error.message}`);
      return previous.find((s) => s.id === meta.id);
    }
  };
  const fx = await refresh(FX);
  const series = await Promise.all(SERIES.map((s) => refresh(s, fx?.value)));
  return [fx, ...series].filter((s) => s !== undefined);
}
