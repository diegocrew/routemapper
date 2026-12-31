/**
 * What a truck job costs and the prices worth asking for it.
 *
 * Numbers in, numbers out: no network, clock or storage, so the app, the
 * workbook check and the site comparison cannot disagree. Bump ENGINE_VERSION
 * when a formula changes; every saved quote records the one it was priced with.
 */
import { amountOf, type Figure, type Unit } from "./figure";
import { convert, toCents, type Currency, type Rates } from "./money";

export const ENGINE_VERSION = "1";

export interface VehicleCosts {
  fuelEmpty: Figure;
  fuelLoaded: Figure;
  fuelPrice: Figure;
  adBlue: Figure;
  tyres: Figure;
  maintenance: Figure;
  driver: Figure;
  lease: Figure;
  depreciation: Figure;
  interest: Figure;
  insurance: Figure;
  overhead: Figure;
}

export interface Trip {
  emptyKm: Figure;
  loadedKm: Figure;
  /** Everything the driver is paid for, waiting included. */
  paidHours: Figure;
  daysUsed: number;
  tolls: Figure;
  ferry: Figure;
  parking: Figure;
  other: Figure;
}

export type LineKey =
  | "fuel" | "adBlue" | "tyres" | "maintenance" | "driver"
  | "tolls" | "ferry" | "parking" | "other"
  | "lease" | "depreciation" | "interest" | "insurance" | "overhead";

export interface CostLine {
  key: LineKey;
  group: "distance" | "time" | "charges" | "fixed";
  /** Null when something it needs is unknown. */
  cents: number | null;
}

export interface TripCost {
  currency: Currency;
  lines: CostLine[];
  /** Null when incomplete; `missing` names the figures to fill in. */
  cashCents: number | null;
  fixedCents: number | null;
  fullCents: number | null;
  missing: string[];
}

export type CostErrorCode = "lease-and-depreciation" | "wrong-unit" | "negative" | "no-currency" | "bad-days" | "bad-margin";

export class CostError extends Error {
  readonly code: CostErrorCode;
  constructor(code: CostErrorCode, detail: string) {
    super(`${code}: ${detail}`);
    this.code = code;
  }
}

const VEHICLE_UNITS: Record<keyof VehicleCosts, Unit> = {
  fuelEmpty: "l/100km", fuelLoaded: "l/100km", fuelPrice: "money/l",
  adBlue: "money/km", tyres: "money/km", maintenance: "money/km", driver: "money/h",
  lease: "money/day", depreciation: "money/day", interest: "money/day", insurance: "money/day", overhead: "money/day",
};
const TRIP_UNITS: Record<Exclude<keyof Trip, "daysUsed">, Unit> = {
  emptyKm: "km", loadedKm: "km", paidHours: "h", tolls: "money", ferry: "money", parking: "money", other: "money",
};

function check(name: string, figure: Figure, unit: Unit) {
  if (figure.unit !== unit) throw new CostError("wrong-unit", `${name} is in ${figure.unit}, not ${unit}`);
  if (figure.value !== null && !(Number.isFinite(figure.value) && figure.value >= 0)) throw new CostError("negative", name);
  if (unit.startsWith("money") && figure.status !== "excluded" && !figure.currency) throw new CostError("no-currency", name);
}

export function checkVehicle(vehicle: VehicleCosts) {
  for (const [name, unit] of Object.entries(VEHICLE_UNITS)) check(name, vehicle[name as keyof VehicleCosts], unit);
  // Both describe paying for the same truck.
  if (vehicle.lease.status !== "excluded" && (vehicle.depreciation.status !== "excluded" || vehicle.interest.status !== "excluded")) {
    throw new CostError("lease-and-depreciation", "a vehicle is leased or owned, not both");
  }
}

const sum = (lines: CostLine[]) =>
  lines.reduce<number | null>((total, { cents }) => (total === null || cents === null ? null : total + cents), 0);

export function costTrip(vehicle: VehicleCosts, trip: Trip, currency: Currency, rates: Rates | null): TripCost {
  checkVehicle(vehicle);
  for (const [name, unit] of Object.entries(TRIP_UNITS)) check(name, trip[name as keyof typeof TRIP_UNITS], unit);
  if (!Number.isInteger(trip.daysUsed) || trip.daysUsed < 0) throw new CostError("bad-days", String(trip.daysUsed));

  const missing = new Set<string>();
  const amount = (name: string, figure: Figure): number | null => {
    const value = amountOf(figure);
    if (value === null) {
      missing.add(name);
      return null;
    }
    if (!figure.unit.startsWith("money") || value === 0) return value;
    const converted = convert(value, figure.currency!, currency, rates);
    if (converted === null) missing.add(`${figure.currency}/${currency}`);
    return converted;
  };
  /** A zero quantity costs nothing, so its unit cost need not be known. */
  const times = (quantity: number | null, name: string, unitCost: Figure) => {
    if (quantity === 0) return 0;
    const cost = amount(name, unitCost);
    return quantity === null || cost === null ? null : quantity * cost;
  };
  const line = (key: LineKey, group: CostLine["group"], value: number | null): CostLine => ({
    key, group, cents: value === null ? null : toCents(value),
  });

  const emptyKm = amount("emptyKm", trip.emptyKm);
  const loadedKm = amount("loadedKm", trip.loadedKm);
  const km = emptyKm === null || loadedKm === null ? null : emptyKm + loadedKm;
  const litresEmpty = times(emptyKm, "fuelEmpty", vehicle.fuelEmpty);
  const litresLoaded = times(loadedKm, "fuelLoaded", vehicle.fuelLoaded);
  const litres = litresEmpty === null || litresLoaded === null ? null : (litresEmpty + litresLoaded) / 100;

  const lines: CostLine[] = [
    line("fuel", "distance", times(litres, "fuelPrice", vehicle.fuelPrice)),
    ...(["adBlue", "tyres", "maintenance"] as const).map((key) => line(key, "distance", times(km, key, vehicle[key]))),
    line("driver", "time", times(amount("paidHours", trip.paidHours), "driver", vehicle.driver)),
    ...(["tolls", "ferry", "parking", "other"] as const).map((key) => line(key, "charges", amount(key, trip[key]))),
    ...(["lease", "depreciation", "interest", "insurance", "overhead"] as const).map((key) =>
      line(key, "fixed", times(trip.daysUsed, key, vehicle[key]))),
  ];
  const cashCents = sum(lines.filter((l) => l.group !== "fixed"));
  const fixedCents = sum(lines.filter((l) => l.group === "fixed"));
  return {
    currency, lines, cashCents, fixedCents,
    fullCents: cashCents === null || fixedCents === null ? null : cashCents + fixedCents,
    missing: [...missing],
  };
}

/** Rounded up, so the margin asked for is always met. */
export function targetPriceCents(fullCents: number, margin: number): number {
  if (!(margin >= 0 && margin < 1)) throw new CostError("bad-margin", String(margin));
  return Math.ceil(fullCents / (1 - margin) - 1e-6);
}

export interface QuoteInput {
  vehicle: VehicleCosts;
  job: Trip;
  /** What the truck would do without this job, and what that would earn. */
  alternative: Trip;
  alternativeIncome: Figure;
  /** Income from a load for the way back. Only a booked one lowers the price asked here. */
  returnIncome: Figure;
  returnBooked: boolean;
  /** Learned from earlier trips and accepted by the user. */
  adjustmentsCents: number;
  targetMargin: number;
  currency: Currency;
  rates: Rates | null;
}

export interface QuoteResult {
  job: TripCost;
  alternative: TripCost;
  /** Job costs with the accepted corrections in them. */
  cashCents: number | null;
  fullCents: number | null;
  /** Below this the truck is better off without the job. */
  walkAwayCents: number | null;
  /** The same, when the extra days could have been sold to someone else. */
  walkAwayWithDaysCents: number | null;
  targetCents: number | null;
  missing: string[];
}

export function priceQuote(input: QuoteInput): QuoteResult {
  const { currency, rates, vehicle } = input;
  const job = costTrip(vehicle, input.job, currency, rates);
  const alternative = costTrip(vehicle, input.alternative, currency, rates);
  const missing = new Set([...job.missing, ...alternative.missing.map((name) => `alternative.${name}`)]);

  const income = (name: string, figure: Figure) => {
    check(name, figure, "money");
    const value = amountOf(figure);
    const converted = value === null ? null : value === 0 ? 0 : convert(value, figure.currency!, currency, rates);
    if (converted === null) missing.add(value === null ? name : `${figure.currency}/${currency}`);
    return converted === null ? null : toCents(converted);
  };
  const otherIncome = income("alternativeIncome", input.alternativeIncome);
  const booked = input.returnBooked ? income("returnIncome", input.returnIncome) : 0;

  const cashCents = job.cashCents === null ? null : job.cashCents + input.adjustmentsCents;
  const fullCents = job.fullCents === null ? null : job.fullCents + input.adjustmentsCents;
  const walkAwayCents =
    cashCents === null || alternative.cashCents === null || otherIncome === null || booked === null
      ? null
      : cashCents - booked - (alternative.cashCents - otherIncome);
  const extraDays = Math.max(0, input.job.daysUsed - input.alternative.daysUsed);
  const extraFixed = job.fixedCents === null ? null : extraDays === 0 ? 0 : Math.round((job.fixedCents / input.job.daysUsed) * extraDays);
  return {
    job, alternative, cashCents, fullCents, walkAwayCents,
    walkAwayWithDaysCents: walkAwayCents === null || extraFixed === null ? null : walkAwayCents + extraFixed,
    targetCents: fullCents === null || booked === null ? null : targetPriceCents(fullCents, input.targetMargin) - booked,
    missing: [...missing],
  };
}

export type Verdict = "below-walk-away" | "below-full-cost" | "below-target" | "at-target";

export function judgeOffer(offerCents: number, quote: QuoteResult, bookedCents = 0): Verdict | null {
  const { walkAwayCents, fullCents, targetCents } = quote;
  if (walkAwayCents === null || fullCents === null || targetCents === null) return null;
  if (offerCents < walkAwayCents) return "below-walk-away";
  if (offerCents < fullCents - bookedCents) return "below-full-cost";
  return offerCents < targetCents ? "below-target" : "at-target";
}
