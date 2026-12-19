import { createContext, useContext } from "react";
import costsData from "../data/costs.config.json";
import { marketSeries } from "../engine/marketRates";

export type Currency = "EUR" | "USD";
export type Units = "metric" | "imperial";

export interface Settings {
  currency: Currency;
  units: Units;
}

export const DEFAULT_SETTINGS: Settings = { currency: "EUR", units: "metric" };

const STORAGE_KEY = "routemapper.settings";

/** Browsers can refuse storage outright (private windows, blocked cookies), which must not stop the app. */
export function loadSettings(): Settings {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<Settings> | null;
    return {
      currency: saved?.currency === "USD" ? "USD" : "EUR",
      units: saved?.units === "imperial" ? "imperial" : "metric",
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Not remembered next time; nothing else depends on it.
  }
}

const KM_PER_MILE = 1.609344;
const M_PER_FOOT = 0.3048;
const CM_PER_INCH = 2.54;
/** US short tons and US gallons: the units freight and fuel are priced in where dollars and miles are used. */
const TONNES_PER_US_TON = 0.90718474;
const LITRES_PER_US_GALLON = 3.785411784;

const REFERENCE_RATE = costsData.market.reference.eurusd;
/** The exchange rate in use: the latest ECB one, refreshed weekly with the other prices. */
export const exchangeRate = marketSeries.find((s) => s.id === "eurusd") ?? {
  value: REFERENCE_RATE,
  observedAt: costsData.market.reference.label,
};

const NUMBER = "(\\d[\\d,]*(?:\\.\\d+)?)";
const parse = (digits: string) => Number(digits.replaceAll(",", ""));
/** Keeps roughly the precision the original was given in. */
const show = (value: number) =>
  value.toLocaleString("en-US", { maximumFractionDigits: Math.abs(value) < 100 ? 1 : 0 });

const TO_IMPERIAL: [RegExp, (...digits: string[]) => string][] = [
  [new RegExp(`${NUMBER}→${NUMBER} mm\\b`, "g"), (a, b) => `${show(parse(a) / 25.4)}→${show(parse(b) / 25.4)} in`],
  [new RegExp(`${NUMBER}(k?) km²`, "g"), (n, k) => `${show(parse(n) / KM_PER_MILE ** 2)}${k} sq mi`],
  [new RegExp(`${NUMBER} km/h\\b`, "g"), (n) => `${show(parse(n) / KM_PER_MILE)} mph`],
  [new RegExp(`${NUMBER} km\\b`, "g"), (n) => `${show(parse(n) / KM_PER_MILE)} mi`],
  [new RegExp(`${NUMBER} cm\\b`, "g"), (n) => `${show(parse(n) / CM_PER_INCH)} in`],
  [new RegExp(`${NUMBER} m\\b`, "g"), (n) => `${show(parse(n) / M_PER_FOOT)} ft`],
];
const TO_METRIC: [RegExp, (...digits: string[]) => string][] = [
  [new RegExp(`${NUMBER} ft\\b`, "g"), (n) => `${show(parse(n) * M_PER_FOOT)} m`],
];

/**
 * Converts the measurements inside a ready-made label, e.g. "56 km S of
 * Champerico". Navigational warnings are left exactly as issued: they are the
 * official wording of a safety message.
 */
export function localiseText(text: string, units: Units): string {
  if (/^NAVAREA/.test(text)) return text;
  return (units === "imperial" ? TO_IMPERIAL : TO_METRIC).reduce(
    (out, [pattern, convert]) => out.replace(pattern, (_, ...groups) => convert(...(groups as string[]))),
    text,
  );
}

/** Everything the UI needs to show the model's euros, kilometres and tonnes in the chosen currency and units. */
export function createFormat({ currency, units }: Settings, usdPerEur = exchangeRate.value, referenceRate = REFERENCE_RATE) {
  const symbol = currency === "USD" ? "$" : "€";
  const perEuro = currency === "USD" ? usdPerEur : 1;
  const imperial = units === "imperial";
  const tonnesPerUnit = imperial ? TONNES_PER_US_TON : 1;
  return {
    units,
    currencyName: currency === "USD" ? "dollars" : "euros",
    toCurrency: (eur: number) => eur * perEuro,
    /** An amount already in the chosen currency. */
    price: (amount: number) => `${symbol}${Math.round(amount).toLocaleString("en-US")}`,
    distance: (km: number) => `${Math.round(imperial ? km / KM_PER_MILE : km).toLocaleString("en-US")} ${imperial ? "mi" : "km"}`,
    perDistance: imperial ? "per mile" : "per km",
    fuel: (eurPerLitre: number) =>
      `${symbol}${(eurPerLitre * perEuro * (imperial ? LITRES_PER_US_GALLON : 1)).toFixed(2)}/${imperial ? "gal" : "L"}`,
    /**
     * A ratio against the reference year, restated in the chosen currency. The
     * exchange rate has moved since too, so the same price can be up in euros
     * and down in dollars.
     */
    againstReference: (ratio: number) => ratio * (currency === "USD" ? usdPerEur / referenceRate : 1),
    weightUnit: imperial ? "US tons" : "t",
    weight: (tonnes: number) => Number((tonnes / tonnesPerUnit).toFixed(1)),
    toTonnes: (weight: number) => weight * tonnesPerUnit,
    text: (label: string) => localiseText(label, units),
  };
}

export type Format = ReturnType<typeof createFormat>;

export const FormatContext = createContext<Format>(createFormat(DEFAULT_SETTINGS));
export const useFormat = () => useContext(FormatContext);
