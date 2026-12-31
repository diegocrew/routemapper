import { expect, it } from "vitest";
import { failingSourcesFor, sourceFreshness, type FeedSourceStatus } from "./feedFreshness";
import { approaches, areaCoverage, regions, routeCoverage } from "./coverage";
import { corridors } from "./corridors";

const source: FeedSourceStatus = {
  id: "usgs", label: "USGS", status: "ok", lastSuccessAt: "2026-09-10T00:00:00Z",
  expiresAt: "2026-09-11T00:00:00Z", retainedZones: 0,
};

it("does not report an old successful refresh as current", () => {
  expect(sourceFreshness(source, Date.parse("2026-09-10T12:00:00Z"))).toBe("current");
  expect(sourceFreshness(source, Date.parse(source.expiresAt!))).toBe("unavailable");
  expect(sourceFreshness({ ...source, expiresAt: null }, Date.now())).toBe("unavailable");
});

it("does not conflate ocean coverage with coastal backup or missing feeds", () => {
  const feeds = { updatedAt: null, sources: [{ ...source, id: "toulon" }] };
  const now = Date.parse("2026-09-10T10:00:00Z");
  const area = regions.find((r) => r.area === "III")!;
  expect(areaCoverage(area, feeds, now)).toBe("partial");
  expect(areaCoverage(area, feeds, now + 86400000)).toBe("unavailable");
  expect(areaCoverage(regions.find((r) => r.area === "VII")!, feeds, now)).toBe("unmonitored");
  for (const corridor of corridors) expect(approaches[corridor.zoneId]?.length).toBeGreaterThan(0);
  expect(routeCoverage({ legs: [{ mode: "sea", zones: { suez_canal: 2 } }] }, feeds, now)).toContain("NAVAREA IX: unmonitored");
});

it("distinguishes retained observations from unavailable data", () => {
  const now = Date.parse("2026-09-10T12:00:00Z");
  expect(sourceFreshness({ ...source, status: "stale", retainedZones: 2 }, now)).toBe("stale");
  expect(sourceFreshness({ ...source, status: "unavailable" }, now)).toBe("unavailable");
});
it("reports a partly read feed as partial, and as unable to vouch for its count", () => {
  const now = Date.parse("2026-09-10T12:00:00Z");
  const partial = { ...source, id: "jtwc", label: "JTWC", status: "partial" as const, error: "sh0227: Unreadable JTWC warning" };
  expect(sourceFreshness(partial, now)).toBe("partial");
  expect(sourceFreshness(partial, Date.parse(source.expiresAt!))).toBe("unavailable");
  const data = { updatedAt: null, sources: [partial, { ...source, id: "nhc", label: "NOAA NHC" }] };
  expect(failingSourcesFor("cyclone", data, now)).toEqual([{ id: "jtwc", label: "JTWC", reason: "sh0227: Unreadable JTWC warning" }]);
});

it("names the feeds that cannot vouch for a hazard kind's count", () => {
  const now = Date.parse("2026-09-10T12:00:00Z");
  const data = {
    updatedAt: "2026-09-10T00:00:00Z",
    sources: [
      source,
      { ...source, id: "emsc", label: "EMSC" },
      { ...source, id: "jtwc", label: "JTWC" },
      { ...source, id: "nhc", label: "NOAA NHC", status: "unavailable" as const, error: "503 Service Unavailable" },
    ],
  };
  expect(failingSourcesFor("earthquake", data, now)).toEqual([]);
  expect(failingSourcesFor("cyclone", data, now)).toEqual([{ id: "nhc", label: "NOAA NHC", reason: "503 Service Unavailable" }]);
  expect(failingSourcesFor("wildfire", data, now).map((s) => s.id)).toEqual(["firms", "gdacs"]);
  // Conflict has no feed that can publish a false zero.
  expect(failingSourcesFor("conflict", data, now)).toEqual([]);
});
