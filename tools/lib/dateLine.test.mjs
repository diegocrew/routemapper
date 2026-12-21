import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchJson } from "./http.mjs";
import { createZoneGrid, zonesOnEdge } from "./geo.mjs";
import { boxLon, meanLon, wrapLon } from "./sphere.mjs";
import { fetchAshZones } from "../feeds/awc.mjs";
import { fetchNavWarningZones } from "../feeds/nga.mjs";
import { fetchStormZones } from "../feeds/nhc.mjs";
import { fetchWeatherZones } from "../feeds/nws.mjs";
import { capAreas } from "../feeds/wmo.mjs";

vi.mock("./http.mjs", () => ({ fetchJson: vi.fn(), fetchText: vi.fn() }));
afterEach(() => vi.resetAllMocks());

/** On the date line, from either side of it. */
const onDateLine = (lon) => expect(Math.abs(lon)).toBeCloseTo(180, 1);

describe("longitudes across the date line", () => {
  it("averages where the points are, and leaves ordinary ones alone", () => {
    onDateLine(meanLon([179, -179]));
    onDateLine(boxLon([-179, 179, 179.5]));
    onDateLine(meanLon([178, -179, -179]));
    expect(meanLon([10, 20, 60])).toBe(30);
    expect(boxLon([10, 20, 60])).toBe(35);
    expect(meanLon([-1, 1])).toBe(0);
    expect([wrapLon(181), wrapLon(-181), wrapLon(180), wrapLon(12.345)]).toEqual([-179, 179, 180, 12.345]);
  });
});

describe("offline zone tagging across the date line", () => {
  const circle = (lon) => ({ id: "storm", center: [lon, 0], radiusKm: 100 });

  it.each([[179.8, -179.8], [-179.8, 179.8]])("finds a circle at %d from the other side", (center, point) => {
    const grid = createZoneGrid([circle(center)]);
    expect(grid.at(point, 0)).toHaveLength(1);
    expect(grid.at(center, 0)).toHaveLength(1);
    expect(grid.at(0, 0)).toEqual([]);
  });

  it("lists a zone once per cell, so its distance is not charged twice", () => {
    const ring = { id: "ring", polygon: [[-180, -5], [180, -5], [180, 5], [-180, 5]] };
    expect(createZoneGrid([ring]).at(-175, 0)).toHaveLength(1);
    expect(createZoneGrid([ring]).at(180, 0)).toHaveLength(1);
  });

  it("charges a leg for the whole width of a circle on the line, in both directions", () => {
    const nodes = new Map([["west", { lat: 0, lon: 175 }], ["east", { lat: 0, lon: -175 }]]);
    const leg = { from: "west", to: "east", via: [[185, 0]] };
    const back = { from: "east", to: "west", via: [[-185, 0]] };
    for (const edge of [leg, back]) {
      for (const lon of [180, 179.8, -179.8]) expect(zonesOnEdge(edge, "sea", [circle(lon)], nodes).storm).toBeGreaterThan(150);
    }
  });
});

describe("feeds that reduce a shape to a circle", () => {
  const ring = [[179, 50], [-179, 50], [-179, 52], [179, 52]];

  it("AWC ash", async () => {
    fetchJson.mockResolvedValueOnce([{ hazard: "VA", icaoId: "A", firId: "B", qualifier: "ERUPTION X", coords: ring.map(([lon, lat]) => ({ lon, lat })) }]);
    const [zone] = await fetchAshZones();
    onDateLine(zone.center[0]);
    expect(zone.radiusKm).toBeLessThan(200);
  });

  it("NGA warnings, which used to be thrown away for spanning the globe", async () => {
    fetchJson.mockResolvedValueOnce({ "broadcast-warn": [{ navArea: "XII", msgYear: 2026, msgNumber: 1, text: "GUNNERY EXERCISE HAZARDOUS OPERATIONS IN AREA BOUND BY 50-00.0N 179-30.0E 50-00.0N 179-30.0W" }] });
    const [zone] = await fetchNavWarningZones();
    onDateLine(zone.center[0]);
  });

  it("NWS alerts", async () => {
    fetchJson.mockResolvedValueOnce({ features: [{ properties: { event: "Blizzard Warning", id: "a.b.c", areaDesc: "Aleutians" }, geometry: { type: "Polygon", coordinates: [ring] } }] });
    const [zone] = await fetchWeatherZones();
    onDateLine(zone.center[0]);
  });

  it("WMO warnings", () => {
    const [area] = capAreas("<polygon>-17,179 -17,-179 -18,-179 -18,179</polygon>");
    onDateLine(area.center.lon);
    expect(area.radiusKm).toBeLessThan(250);
  });

  it("NHC tracks that run over the line", async () => {
    fetchJson.mockResolvedValueOnce({ activeStorms: [{ id: "cp01", name: "Test", latitudeNumeric: 15, longitudeNumeric: -178, intensity: 70, movementSpeed: 15, movementDir: 270, lastUpdate: "2026-08-01T00:00:00Z" }] });
    const lons = (await fetchStormZones()).map((z) => z.center[0]);
    expect(lons[0]).toBe(-178);
    for (const lon of lons.slice(1)) expect(lon).toBeGreaterThan(160);
    for (const lon of lons) expect(Math.abs(lon)).toBeLessThanOrEqual(180);
  });
});
