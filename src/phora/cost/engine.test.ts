import { describe, expect, it } from "vitest";
import { CostError, costTrip, judgeOffer, priceQuote, targetPriceCents, type QuoteInput, type Trip, type VehicleCosts } from "./engine";
import { excluded, type Figure, type Unit } from "./figure";
import { convert, type Currency, type Rates } from "./money";

const fig = (value: number | null, unit: Unit, currency: Currency = "EUR"): Figure => ({
  value, unit, currency: unit.startsWith("money") ? currency : undefined,
  status: value === null ? "unknown" : "quoted", source: "test", observedAt: "2026-12-25",
});
const none = excluded("money/day");
export const vehicle: VehicleCosts = {
  fuelEmpty: fig(24, "l/100km"), fuelLoaded: fig(30, "l/100km"), fuelPrice: fig(1.4, "money/l"),
  adBlue: fig(0, "money/km"), tyres: fig(0.04, "money/km"), maintenance: fig(0.06, "money/km"), driver: fig(22, "money/h"),
  lease: fig(150, "money/day"), depreciation: none, interest: none, insurance: none, overhead: none,
};
const trip = (emptyKm: number, loadedKm: number, hours: number, daysUsed: number, tolls: Figure): Trip => ({
  emptyKm: fig(emptyKm, "km"), loadedKm: fig(loadedKm, "km"), paidHours: fig(hours, "h"), daysUsed, tolls,
  ferry: excluded("money"), parking: excluded("money"), other: excluded("money"),
});
const home = trip(600, 0, 9.5, 1, fig(120, "money"));
const job = trip(40, 620, 14, 2, fig(132, "money"));
const input: QuoteInput = {
  vehicle, job, alternative: home, alternativeIncome: excluded("money"), returnIncome: excluded("money"),
  returnBooked: false, adjustmentsCents: 0, targetMargin: 0.1, currency: "EUR", rates: null,
};
const rates: Rates = { perEur: { CZK: 25, PLN: 4 }, observedAt: "2026-12-24", source: "ECB" };

describe("trip cost", () => {
  it("prices the plan's worked example to the cent", () => {
    expect(costTrip(vehicle, home, "EUR", null)).toMatchObject({ cashCents: 59060, fullCents: 74060 });
    expect(costTrip(vehicle, job, "EUR", null)).toMatchObject({ cashCents: 77984, fullCents: 107984 });
    expect(priceQuote(input)).toMatchObject({ walkAwayCents: 18924, walkAwayWithDaysCents: 33924, targetCents: 119983, missing: [] });
  });

  it("rounds the target price up, and only when it has to", () => {
    expect(targetPriceCents(75400, 0.25)).toBe(100534);
    expect(targetPriceCents(9000, 0.1)).toBe(10000);
    expect(() => targetPriceCents(9000, 1)).toThrow(CostError);
  });

  it("is incomplete, not free, when a toll is unknown", () => {
    const quote = priceQuote({ ...input, job: { ...job, tolls: fig(null, "money") } });
    expect(quote).toMatchObject({ walkAwayCents: null, targetCents: null, missing: ["tolls"] });
    expect(quote.job.fixedCents).toBe(30000);
    expect(judgeOffer(1_000_000, quote)).toBeNull();
  });

  it("names what the alternative is missing", () => {
    expect(priceQuote({ ...input, alternative: { ...home, paidHours: fig(null, "h") } }).missing).toEqual(["alternative.paidHours"]);
  });

  it("rejects lease and depreciation together, wrong units and negative costs", () => {
    expect(() => costTrip({ ...vehicle, depreciation: fig(40, "money/day") }, job, "EUR", null)).toThrow(/lease-and-depreciation/);
    expect(() => costTrip({ ...vehicle, driver: fig(22, "money/day") }, job, "EUR", null)).toThrow(/wrong-unit/);
    expect(() => costTrip(vehicle, { ...job, tolls: fig(-1, "money") }, "EUR", null)).toThrow(/negative/);
    expect(() => costTrip(vehicle, { ...job, daysUsed: 1.5 }, "EUR", null)).toThrow(/bad-days/);
  });
});

describe("currencies", () => {
  it("converts with the saved rate, and refuses to add without one", () => {
    expect(convert(100, "CZK", "PLN", rates)).toBeCloseTo(16);
    const czech = { ...job, tolls: fig(3300, "money", "CZK") };
    expect(costTrip(vehicle, czech, "EUR", rates).cashCents).toBe(77984);
    const without = costTrip(vehicle, czech, "EUR", null);
    expect(without.cashCents).toBeNull();
    expect(without.missing).toEqual(["CZK/EUR"]);
  });
});

describe("prices", () => {
  it("counts a return load only once it is booked", () => {
    const possible = { ...input, returnIncome: fig(300, "money") };
    expect(priceQuote(possible).targetCents).toBe(119983);
    expect(priceQuote({ ...possible, returnBooked: true })).toMatchObject({ targetCents: 89983, walkAwayCents: -11076 });
  });

  it("raises the walk-away price by what another job would earn", () => {
    expect(priceQuote({ ...input, alternativeIncome: fig(500, "money") }).walkAwayCents).toBe(68924);
  });

  it("adds accepted corrections to every price", () => {
    expect(priceQuote({ ...input, adjustmentsCents: 5500 })).toMatchObject({ walkAwayCents: 24424, fullCents: 113484, targetCents: 126094 });
  });

  it("says where an offer stands", () => {
    const quote = priceQuote(input);
    expect([10000, 70000, 110000, 119983].map((offer) => judgeOffer(offer, quote))).toEqual([
      "below-walk-away", "below-full-cost", "below-target", "at-target",
    ]);
  });
});
