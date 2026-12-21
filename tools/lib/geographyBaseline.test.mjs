import { expect, it } from "vitest";
import { compareToBaseline } from "./geographyBaseline.mjs";

const baseline = { sea: { "a>b": 40, "c>d": 60 }, rail: {} };

it("accepts the reviewed list, and small drift in it", () => {
  expect(compareToBaseline({ sea: { "a>b": 45, "c>d": 50 }, rail: {} }, baseline)).toEqual({ problems: [], resolved: [] });
});

it("reports a new leg even when another one was repaired", () => {
  const { problems, resolved } = compareToBaseline({ sea: { "a>b": 40, "e>f": 30 }, rail: { "g>h": 90 } }, baseline);
  expect(problems).toEqual(["new: sea e>f crosses 30 km of the wrong medium", "new: rail g>h crosses 90 km of the wrong medium"]);
  expect(resolved).toEqual(["sea c>d"]);
});

it("reports a leg that got worse, and never accepts one with an unknown end", () => {
  expect(compareToBaseline({ sea: { "a>b": 46 } }, baseline).problems).toEqual(["worse: sea a>b went from 40 to 46 km"]);
  expect(compareToBaseline({ sea: { "a>b": Infinity } }, baseline).problems).toHaveLength(1);
});
