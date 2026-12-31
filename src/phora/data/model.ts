/** What the app keeps, all of it in this browser only. */
import { amountOf, type Figure } from "../cost/figure";
import { checkVehicle, priceQuote, type QuoteInput, type VehicleCosts } from "../cost/engine";
import { convert, CURRENCIES, type Currency, type Rates } from "../cost/money";
import type { DriverRules } from "../hours/hours";
import { CAUSES, laneKey, normalise, type Actual, type Decision, type FinishedTrip, type Prediction } from "../learn/learn";
import { restoreProject, type LocateForm } from "../ui/locateForm";
import ratesData from "./rates.json";

export type Country = "SK" | "CZ" | "PL";
export const COUNTRIES: Country[] = ["SK", "CZ", "PL"];
export const latestRates: Rates = ratesData.rates;

export interface Vehicle {
  id: string;
  name: string;
  currency: Currency;
  rules: DriverRules;
  /** Set when the fuel price follows this country's average rather than the haulier's own. */
  fuelCountry: Country | null;
  costs: VehicleCosts;
}

/** Everything but `actual` is written once: a prediction edited afterwards teaches nothing. */
export interface SavedQuote {
  id: string;
  createdAt: string;
  engineVersion: string;
  from: string;
  to: string;
  customer: string;
  vehicleId: string;
  vehicleName: string;
  input: QuoteInput;
  waitingHours: number;
  walkAwayCents: number;
  targetCents: number;
  plan: Prediction;
  actual: Actual | null;
}

export interface Backup {
  app: "phora";
  version: 1;
  vehicles: Vehicle[];
  quotes: SavedQuote[];
  decisions: Decision[];
  projects: LocateForm[];
}

export function dieselFigure(country: Country, currency: Currency, rates: Rates = latestRates): Figure {
  const diesel = ratesData.diesel.find((d) => d.country === country)!;
  const value = convert(diesel.eurPerLitre, "EUR", currency, rates);
  return {
    value: value === null ? null : Number(value.toFixed(3)), unit: "money/l", currency, status: value === null ? "unknown" : "modelled",
    source: `EU Weekly Oil Bulletin, ${country}`, observedAt: diesel.observedAt,
  };
}

/** The vehicle's costs today: a followed fuel price moves with each refresh. */
export const currentCosts = (vehicle: Vehicle): VehicleCosts =>
  vehicle.fuelCountry ? { ...vehicle.costs, fuelPrice: dieselFigure(vehicle.fuelCountry, vehicle.currency) } : vehicle.costs;

/** Null when the quote is incomplete: there is nothing to compare a trip with. */
export function predictionOf(input: QuoteInput, waitingHours: number, priceCents: number | null): Prediction | null {
  const { job } = priceQuote(input);
  const [km, hours] = [(amountOf(input.job.emptyKm) ?? 0) + (amountOf(input.job.loadedKm) ?? 0), amountOf(input.job.paidHours) ?? 0];
  if (job.cashCents === null || km <= 0 || hours <= 0) return null;
  const cents = (key: string) => job.lines.find((line) => line.key === key)!.cents!;
  return {
    km, hours, waitingHours, priceCents, tollsCents: cents("tolls"), fuelCents: cents("fuel"),
    wearCentsPerKm: (cents("adBlue") + cents("tyres") + cents("maintenance")) / km,
    driverCentsPerHour: cents("driver") / hours,
  };
}

export const finishedTrips = (quotes: SavedQuote[]): FinishedTrip[] =>
  quotes.flatMap((q) => (q.actual ? [{ ...keysOf(q), currency: q.input.currency, plan: q.plan, actual: q.actual }] : []));

export const keysOf = (q: Pick<SavedQuote, "from" | "to" | "customer" | "vehicleId">) => ({
  lane: q.from.trim() && q.to.trim() ? laneKey(q.from, q.to) : "", customer: normalise(q.customer), vehicleId: q.vehicleId,
});

const validDate = (value: string) => typeof value === "string" && Number.isFinite(Date.parse(value));
const nonNegative = (n: number) => Number.isFinite(n) && n >= 0;

function checkFigures(figures: VehicleCosts | QuoteInput["job"]) {
  for (const [key, figure] of Object.entries(figures)) {
    if (key === "daysUsed") continue;
    checkFigure(figure);
  }
}

function checkFigure(figure: Figure) {
  if (!["quoted", "modelled", "overridden", "excluded", "unknown"].includes(figure.status)
    || (figure.currency !== undefined && !CURRENCIES.includes(figure.currency))
    || typeof figure.source !== "string" || typeof figure.observedAt !== "string"
    || (figure.status !== "excluded" && figure.status !== "unknown" && !Number.isFinite(figure.value))) {
    throw new Error("damaged cost figure");
  }
}

/** Checks a file before it replaces anything. Throws on the first thing that is wrong. */
export function readBackup(text: string): Backup {
  const data = JSON.parse(text) as Backup;
  if (data?.app !== "phora" || data.version !== 1) throw new Error("not a PHORA backup");
  for (const key of ["vehicles", "quotes", "decisions", "projects"] as const) {
    const list = data[key];
    if (!Array.isArray(list) || list.some((item) => typeof item?.id !== "string" || !item.id.trim())
      || new Set(list.map((item) => item.id)).size !== list.length) throw new Error(`damaged list: ${key}`);
  }
  const checkTrip = (trip: Prediction | Actual, what: string) => {
    for (const key of ["km", "hours", "waitingHours", "fuelCents", "tollsCents"] as const) {
      if (!nonNegative(trip[key])) throw new Error(`damaged ${what}: ${key}`);
    }
    if (trip.waitingHours > trip.hours) throw new Error(`damaged ${what}: waiting hours`);
  };
  for (const vehicle of data.vehicles) {
    if (typeof vehicle.name !== "string" || !CURRENCIES.includes(vehicle.currency)
      || !["eu-561", "exempt"].includes(vehicle.rules)) throw new Error("damaged vehicle");
    if (vehicle.fuelCountry !== null && !COUNTRIES.includes(vehicle.fuelCountry)) throw new Error("damaged vehicle");
    checkVehicle(vehicle.costs);
    checkFigures(vehicle.costs);
  }
  for (const quote of data.quotes) {
    const { input, plan, actual } = quote;
    if (![quote.from, quote.to, quote.customer, quote.vehicleId, quote.vehicleName, quote.engineVersion].every((s) => typeof s === "string")
      || !validDate(quote.createdAt) || !nonNegative(quote.waitingHours)
      || ![quote.walkAwayCents, quote.targetCents, input.adjustmentsCents].every(Number.isSafeInteger)
      || !CURRENCIES.includes(input.currency) || typeof input.returnBooked !== "boolean"
      || !Number.isFinite(input.targetMargin)) throw new Error("damaged quote");
    const rates = input.rates;
    if (rates !== null && (!validDate(rates.observedAt) || typeof rates.source !== "string"
      || !rates.perEur || typeof rates.perEur !== "object" || Array.isArray(rates.perEur)
      || Object.values(rates.perEur).some((n) => !Number.isFinite(n) || n <= 0))) throw new Error("damaged rates");
    if (priceQuote(input).missing.length) throw new Error("incomplete quote");
    checkFigures(input.vehicle);
    checkFigures(input.job);
    checkFigures(input.alternative);
    checkFigure(input.alternativeIncome);
    checkFigure(input.returnIncome);
    checkTrip(plan, "quote");
    if (!plan.km || !plan.hours || !nonNegative(plan.driverCentsPerHour) || !nonNegative(plan.wearCentsPerKm)
      || (plan.priceCents !== null && !nonNegative(plan.priceCents))) throw new Error("damaged prediction");
    if (actual !== null) {
      checkTrip(actual, "trip");
      if (actual.paidCents !== null && !nonNegative(actual.paidCents)) throw new Error("damaged trip payment");
    }
  }
  for (const d of data.decisions) {
    if (!["vehicle", "customer", "lane"].includes(d.scope) || typeof d.key !== "string" || !d.key
      || !CAUSES.includes(d.cause) || !CURRENCIES.includes(d.currency) || typeof d.accepted !== "boolean"
      || !Number.isFinite(d.value) || !Number.isInteger(d.trips) || d.trips < 1
      || !Number.isInteger(d.agreeing) || d.agreeing < 0 || d.agreeing > d.trips) throw new Error("damaged correction");
  }
  const { app, version, vehicles, quotes, decisions, projects } = data;
  return { app, version, vehicles, quotes, decisions, projects: projects.map(restoreProject) };
}
