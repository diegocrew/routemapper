/**
 * What finished trips teach about the next quote. Predictions are frozen when
 * the quote is saved and always compared without the corrections in force at the
 * time, so accepting one does not hide the difference it was learned from.
 */
import type { Currency } from "../cost/money";

export const MIN_TRIPS = 5;

export type Cause = "distance" | "driving" | "waiting" | "tolls" | "fuel";
export const CAUSES: Cause[] = ["distance", "driving", "waiting", "tolls", "fuel"];

/** The figures of a saved quote that a finished trip can be held against. Money is in the quote's currency. */
export interface Prediction {
  km: number;
  /** All paid hours, waiting included. */
  hours: number;
  waitingHours: number;
  tollsCents: number;
  fuelCents: number;
  /** AdBlue, tyres and maintenance per km. */
  wearCentsPerKm: number;
  driverCentsPerHour: number;
  priceCents: number | null;
}

export interface Actual {
  km: number;
  hours: number;
  waitingHours: number;
  tollsCents: number;
  fuelCents: number;
  paidCents: number | null;
}

export interface Difference {
  /** Extra cost by cause; negative when it came out cheaper. */
  causes: Record<Cause, number>;
  costCents: number;
  /** Paid less than quoted is negative. Null when either is not known. */
  priceCents: number | null;
}

/** Splits the extra cost so the causes add up to it exactly: fuel is what the distance does not explain. */
export function explain(plan: Prediction, actual: Actual): Difference {
  const extraKm = actual.km - plan.km;
  const fuelPerKm = plan.km > 0 ? plan.fuelCents / plan.km : 0;
  const waiting = actual.waitingHours - plan.waitingHours;
  const causes: Record<Cause, number> = {
    distance: Math.round(extraKm * (fuelPerKm + plan.wearCentsPerKm)),
    driving: Math.round((actual.hours - plan.hours - waiting) * plan.driverCentsPerHour),
    waiting: Math.round(waiting * plan.driverCentsPerHour),
    tolls: actual.tollsCents - plan.tollsCents,
    fuel: Math.round(actual.fuelCents - plan.fuelCents - extraKm * fuelPerKm),
  };
  return {
    causes,
    costCents: CAUSES.reduce((total, cause) => total + causes[cause], 0),
    priceCents: plan.priceCents === null || actual.paidCents === null ? null : actual.paidCents - plan.priceCents,
  };
}

export function median(values: number[]): number {
  const sorted = values.toSorted((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export interface FinishedTrip {
  lane: string;
  customer: string;
  vehicleId: string;
  currency: Currency;
  plan: Prediction;
  actual: Actual;
}

/** Lanes can miss anywhere. A customer explains waiting, and a vehicle explains fuel; the rest would be coincidence. */
const SCOPE_CAUSES = { lane: CAUSES, customer: ["waiting"], vehicle: ["fuel"] } as const satisfies Record<string, readonly Cause[]>;
export type Scope = keyof typeof SCOPE_CAUSES;

export interface Correction {
  /** Scope, key, cause and currency: accepting a newer figure replaces the old one. */
  id: string;
  scope: Scope;
  key: string;
  cause: Cause;
  currency: Currency;
  /** Cents a trip, or for a vehicle's fuel a share of the planned fuel. */
  value: number;
  /** Trips it is based on, and how many of them missed in this direction. */
  trips: number;
  agreeing: number;
}

export interface Decision extends Correction {
  accepted: boolean;
}

/** Case and spacing are not a different place. */
export const laneKey = (from: string, to: string) => [from, to].map(normalise).join(" → ");
export const normalise = (text: string) => text.trim().replace(/\s+/g, " ").toLocaleLowerCase();

const keyOf = (trip: Pick<FinishedTrip, "lane" | "customer" | "vehicleId">, scope: Scope) =>
  scope === "lane" ? trip.lane : scope === "customer" ? trip.customer : trip.vehicleId;

/** Smaller than this is noise, not a lesson. */
const isWorthwhile = (correction: Correction, trips: FinishedTrip[]) =>
  correction.scope === "vehicle"
    ? Math.abs(correction.value) >= 0.03
    : Math.abs(correction.value) >= 0.01 * median(trips.map(({ plan }) =>
        plan.fuelCents + plan.tollsCents + plan.hours * plan.driverCentsPerHour + plan.km * plan.wearCentsPerKm));

export function suggest(trips: FinishedTrip[], decisions: Decision[]): Correction[] {
  const suggestions: Correction[] = [];
  for (const scope of Object.keys(SCOPE_CAUSES) as Scope[]) {
    const groups = new Map<string, FinishedTrip[]>();
    for (const trip of trips) {
      if (!keyOf(trip, scope)) continue;
      const group = `${keyOf(trip, scope)}|${trip.currency}`;
      groups.set(group, [...(groups.get(group) ?? []), trip]);
    }
    for (const group of groups.values()) {
      if (group.length < MIN_TRIPS) continue;
      const { currency } = group[0];
      const key = keyOf(group[0], scope);
      for (const cause of SCOPE_CAUSES[scope]) {
        const usable = scope === "vehicle" ? group.filter(({ plan }) => plan.fuelCents > 0) : group;
        if (usable.length < MIN_TRIPS) continue;
        const misses = usable.map(({ plan, actual }) => {
          const cents = explain(plan, actual).causes[cause];
          return scope === "vehicle" ? cents / plan.fuelCents : cents;
        });
        const middle = median(misses);
        const correction: Correction = {
          id: [scope, key, cause, currency].join("|"), scope, key, cause, currency,
          value: scope === "vehicle" ? Number(middle.toFixed(3)) : Math.round(middle),
          trips: usable.length,
          agreeing: misses.filter((miss) => Math.sign(miss) === Math.sign(middle)).length,
        };
        // Decided already: ask again only once there are enough new trips to change the answer.
        const decided = decisions.find((d) => d.id === correction.id);
        if (decided && correction.trips < decided.trips + MIN_TRIPS) continue;
        if (!decided && !isWorthwhile(correction, usable)) continue;
        if (decided?.accepted ? decided.value === correction.value : !isWorthwhile(correction, usable)) continue;
        suggestions.push(correction);
      }
    }
  }
  return suggestions;
}

/** One correction per cause, the lane's own first: the same late unloading must not be charged as lane and customer both. */
export function applicable(
  decisions: Decision[],
  quote: Pick<FinishedTrip, "lane" | "customer" | "vehicleId" | "currency">,
  plannedFuelCents: number,
): { correction: Decision; cents: number }[] {
  const matching = decisions.filter((d) => d.accepted && d.currency === quote.currency && d.key === keyOf(quote, d.scope) && d.key !== "");
  return CAUSES.flatMap((cause) => {
    const correction = (["lane", "customer", "vehicle"] as const)
      .map((scope) => matching.find((d) => d.scope === scope && d.cause === cause))
      .find((d) => d !== undefined);
    if (!correction) return [];
    return [{ correction, cents: correction.scope === "vehicle" ? Math.round(correction.value * plannedFuelCents) : correction.value }];
  });
}
