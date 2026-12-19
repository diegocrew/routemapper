import { expect, it } from "vitest";
import { roundedLegPrices } from "./legRounding";

it("rounds legs so they add up exactly to the rounded route total", () => {
  const legs = [100.4, 200.4, 300.4]; // naive rounding: 100 + 200 + 300 = 600, total rounds to 601
  const rounded = roundedLegPrices(legs);
  expect(rounded.reduce((a, b) => a + b, 0)).toBe(Math.round(100.4 + 200.4 + 300.4));
  rounded.forEach((price, i) => expect(Math.abs(price - legs[i])).toBeLessThan(1));
});

it("leaves already-whole amounts alone", () => {
  expect(roundedLegPrices([461, 120, 319])).toEqual([461, 120, 319]);
});
