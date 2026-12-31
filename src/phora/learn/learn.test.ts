import { describe, expect, it } from "vitest";
import { applicable, explain, laneKey, median, suggest, type Actual, type Decision, type FinishedTrip, type Prediction } from "./learn";

const plan: Prediction = {
  km: 600, hours: 12, waitingHours: 1, tollsCents: 12000, fuelCents: 24000, wearCentsPerKm: 10, driverCentsPerHour: 2200, priceCents: 120000,
};
const asPlanned: Actual = { km: 600, hours: 12, waitingHours: 1, tollsCents: 12000, fuelCents: 24000, paidCents: 120000 };
const trip = (extraWait: number, over: Partial<FinishedTrip> = {}): FinishedTrip => ({
  lane: laneKey("Žilina", "Brno"), customer: "acme", vehicleId: "v1", currency: "EUR", plan,
  actual: { ...asPlanned, hours: 12 + extraWait, waitingHours: 1 + extraWait }, ...over,
});
const eight = [2.5, 2.5, 0, 2.5, 3, 2.5, 0, 4].map((wait) => trip(wait));

describe("explaining a finished trip", () => {
  it("finds nothing when the trip went to plan", () => {
    expect(explain(plan, asPlanned)).toMatchObject({ costCents: 0, priceCents: 0 });
  });

  it("splits the extra cost by cause without losing any", () => {
    const actual = { km: 650, hours: 15, waitingHours: 3.5, tollsCents: 13000, fuelCents: 27000, paidCents: 115000 };
    const { causes, costCents, priceCents } = explain(plan, actual);
    expect(causes).toEqual({ distance: 2500, driving: 1100, waiting: 5500, tolls: 1000, fuel: 1000 });
    const cost = (t: { km: number; hours: number; tollsCents: number; fuelCents: number }) => t.km * 10 + t.hours * 2200 + t.tollsCents + t.fuelCents;
    expect(costCents).toBe(cost(actual) - cost(plan));
    expect(priceCents).toBe(-5000);
  });
});

describe("suggesting corrections", () => {
  it("needs five trips", () => {
    expect(suggest(eight.slice(0, 4), [])).toEqual([]);
  });

  it("uses the median and counts the trips that agree, as in the plan's example", () => {
    expect(suggest(eight, []).find((s) => s.scope === "lane")).toMatchObject({ cause: "waiting", value: 5500, trips: 8, agreeing: 6 });
  });

  it("is not moved by one disaster", () => {
    expect(suggest([0, 0, 0, 0, 40].map((wait) => trip(wait)), [])).toEqual([]);
    expect(median([1, 9, 2, 100])).toBe(5.5);
  });

  it("keeps currencies apart", () => {
    expect(suggest(eight.map((t, i) => ({ ...t, currency: i % 2 ? "EUR" as const : "CZK" as const })), [])).toEqual([]);
  });

  it("does not ask again about a refusal until five more trips are in", () => {
    const refused: Decision[] = suggest(eight, []).map((s) => ({ ...s, accepted: false }));
    expect(suggest([...eight, trip(2.5)], refused)).toEqual([]);
    expect(suggest([...eight, ...[1, 2, 3, 4, 5].map(() => trip(2.5))], refused).length).toBeGreaterThan(0);
  });
});

describe("applying corrections", () => {
  const all: Decision[] = suggest(eight, []).map((s) => ({ ...s, accepted: true }));
  const quote = { lane: laneKey(" žilina", "BRNO "), customer: "acme", vehicleId: "v1", currency: "EUR" as const };

  it("charges the same waiting once, not per lane and per customer", () => {
    expect(all.map((d) => d.scope)).toEqual(["lane", "customer"]);
    expect(applicable(all, quote, 24000).map((a) => a.cents)).toEqual([5500]);
    expect(applicable(all, { ...quote, lane: "elsewhere" }, 24000).map((a) => a.correction.scope)).toEqual(["customer"]);
  });

  it("ignores refused ones and other currencies", () => {
    expect(applicable(all.map((d) => ({ ...d, accepted: false })), quote, 24000)).toEqual([]);
    expect(applicable(all, { ...quote, currency: "PLN" }, 24000)).toEqual([]);
  });

  it("scales a vehicle's fuel with the trip", () => {
    const thirsty = Array.from({ length: 5 }, (_, i) => trip(0, { lane: `lane ${i}`, customer: "", actual: { ...asPlanned, fuelCents: 26400 } }));
    const [fuel] = suggest(thirsty, []);
    expect(fuel).toMatchObject({ scope: "vehicle", cause: "fuel", value: 0.1 });
    expect(applicable([{ ...fuel, accepted: true }], { ...quote, lane: "new" }, 50000)[0].cents).toBe(5000);
  });
});
