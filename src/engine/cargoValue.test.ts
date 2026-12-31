import { expect, it } from "vitest";
import { breakEvenCargoValue } from "./cargoValue";

it("finds the cargo value that justifies a faster route", () => {
  expect(Math.round(breakEvenCargoValue(3000, 27, 0.18)!)).toBe(225_309);
  expect(Math.round(breakEvenCargoValue(3000, 27, 0.1)!)).toBe(405_556);
  expect(breakEvenCargoValue(3000, 0, 0.18)).toBeNull();
  expect(breakEvenCargoValue(-5, 3, 0.18)).toBeNull();
});
