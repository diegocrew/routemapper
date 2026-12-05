import { expect, it } from "vitest";
import { roundedLegUsd } from "./legRounding";

it("rounds legs so they add up exactly to the rounded route total", () => {
  const legs = [100.4, 200.4, 300.4]; // naive rounding: 100 + 200 + 300 = 600, total rounds to 601
  const rounded = roundedLegUsd(legs);
  expect(rounded.reduce((a, b) => a + b, 0)).toBe(Math.round(100.4 + 200.4 + 300.4));
  rounded.forEach((usd, i) => expect(Math.abs(usd - legs[i])).toBeLessThan(1));
});

it("leaves already-whole amounts alone", () => {
  expect(roundedLegUsd([461, 120, 319])).toEqual([461, 120, 319]);
});
