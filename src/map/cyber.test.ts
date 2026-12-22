import { expect, it } from "vitest";
import { recentReports } from "./cyber";

it("includes the exact cutoff and keeps older coverage only in longer windows", () => {
  const now = Date.parse("2026-12-22T12:00:00Z");
  const archive = [7, 30, 365, 366].map((days) => ({
    date: new Date(now - days * 86400000).toISOString(),
    city: "Brno, CZ", coordinates: [16.6, 49.2], title: "Report", url: "https://example.org", basis: "City mention",
  }));
  expect(recentReports(archive, 7, now)).toEqual(archive.slice(0, 1));
  expect(recentReports(archive, 7, now + 1)).toEqual([]);
  expect(recentReports(archive, 30, now)).toEqual(archive.slice(0, 2));
  expect(recentReports(archive, 365, now)).toEqual(archive.slice(0, 3));
  expect(recentReports(archive, 0, now)).toEqual(archive);
});
