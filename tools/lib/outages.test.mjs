import { expect, it } from "vitest";
import { outageActions } from "./outages.mjs";

const now = Date.parse("2026-12-21T18:00:00Z");
const source = (label, status, lastSuccessAt, error) => ({ label, status, lastSuccessAt, error });
const nga = source("NGA", "unavailable", "2026-11-03T18:00:00Z", "503 `maintenance`");

it("opens one issue for a feed that has been down for days, and not a second", () => {
  const { open, close } = outageActions({ sources: [nga] }, [], now);
  expect(open.map((i) => i.title)).toEqual(["Hazard feed down: NGA"]);
  expect(open[0].body).toContain("503 'maintenance'");
  expect(close).toEqual([]);
  expect(outageActions({ sources: [nga] }, [{ number: 7, title: "Hazard feed down: NGA" }], now)).toEqual({ open: [], close: [] });
});

it("leaves short outages and working feeds alone, and reports one that never worked", () => {
  const sources = [
    source("JTWC", "stale", "2026-12-20T18:00:00Z", "x"), source("USGS", "ok", "2026-12-21T18:00:00Z"),
    source("GDACS", "partial", "2026-12-21T18:00:00Z", "x"), source("New", "unavailable", null, "x"),
  ];
  expect(outageActions({ sources }, [], now).open.map((i) => i.title)).toEqual(["Hazard feed down: New"]);
});

it("closes only that feed's issue on recovery", () => {
  const issues = [{ number: 7, title: "Hazard feed down: NGA" }, { number: 8, title: "Something else" }];
  expect(outageActions({ sources: [source("NGA", "ok", "2026-12-21T18:00:00Z")] }, issues, now).close.map((i) => i.number)).toEqual([7]);
});
