import { expect, it } from "vitest";
import { workbook } from "../../src/phora/data/xlsx.ts";
import { readSheet } from "../lib/xlsx.mjs";
import { dieselPrices, findWorkbooks, parseRates } from "./haulageRates.mjs";

const DIESEL = "Gas oil automobile Automotive gas oil Dieselkraftstoff (I)";
const prices = [["in EUR", "Euro-super 95", DIESEL], ["2026-12-21", "1000 l", "1000 l"], ["Czechia", 1500, 1573], ["Poland", 1400, 1599], ["Slovakia", 1500, 1599]];
const taxes = [["", "Since:", DIESEL], ["CZ_", 41275, 21], ["PL_", 40544, 23], ["SK_", 45658, 23]];
const read = (rows) => readSheet(Buffer.from(workbook([{ name: "Prices & <taxes>", rows }])));

it("takes VAT off the bulletin's diesel prices, through a real workbook", () => {
  expect(dieselPrices(read(prices), read(taxes))).toEqual([
    { country: "SK", eurPerLitre: 1.3, vatPercent: 23, observedAt: "2026-12-21" },
    { country: "CZ", eurPerLitre: 1.3, vatPercent: 21, observedAt: "2026-12-21" },
    { country: "PL", eurPerLitre: 1.3, vatPercent: 23, observedAt: "2026-12-21" },
  ]);
});

it("refuses a changed layout rather than guessing", () => {
  expect(() => dieselPrices(read(prices.slice(1)), read(taxes))).toThrow(/euros/);
  expect(() => dieselPrices(read(prices.slice(0, 3)), read(taxes))).toThrow(/Slovakia/);
  expect(() => dieselPrices(read(prices), read(taxes.slice(0, 2)))).toThrow(/VAT/);
});

it("finds the current files on the page", () => {
  const link = (name) => `<a href="/document/download/abc_en?filename=${encodeURIComponent(name)}">`;
  const page = link("Weekly prices without taxes - 2024.xlsx") + link("Weekly prices with Taxes - 2026.xlsx") + link("Oil_Bulletin_Duties_and_taxes.xlsx");
  expect(findWorkbooks(page).prices).toContain("with%20Taxes");
  expect(() => findWorkbooks("<html>")).toThrow(/no prices/);
});

it("reads both exchange rates of the same day", () => {
  const csv = "KEY,CURRENCY,TIME_PERIOD,OBS_VALUE\nx,CZK,2026-12-24,24.493\nx,PLN,2026-12-24,4.4243\n";
  expect(parseRates(csv)).toEqual({ perEur: { CZK: 24.493, PLN: 4.4243 }, observedAt: "2026-12-24", source: "ECB" });
  expect(() => parseRates(csv.split("\n").slice(0, 2).join("\n"))).toThrow(/PLN/);
});
