import { afterEach, describe, expect, it, vi } from "vitest";
import { gridDisk, latLngToCell } from "h3-js";
import { fetchJson, fetchText } from "../lib/http.mjs";
import { fetchAshZones } from "./awc.mjs";
import { fetchGnssZones } from "./gpsjam.mjs";
import { fetchWeatherZones } from "./nws.mjs";
import { checkCzibCoverage, czibBase, parseCzibPage } from "./czib.mjs";
import { iceAnomaly, parseMasie } from "./seaIce.mjs";
import { fetchGatunConditions } from "./gatun.mjs";

vi.mock("../lib/http.mjs", () => ({ fetchJson: vi.fn(), fetchText: vi.fn() }));
afterEach(() => { vi.resetAllMocks(); vi.useRealTimers(); });

const isoDay = (offsetDays = 0) => new Date(Date.now() - offsetDays * 86_400_000).toISOString().slice(0, 10);

describe("volcanic ash SIGMETs", () => {
  const va = {
    icaoId: "WAAA", seriesId: "24", hazard: "VA", qualifier: "ERUPTION MT SEMERU", firName: "WAAF UJUNG PANDANG",
    top: 15000, receiptTime: "2026-12-05T15:55:49Z", validTimeTo: 1796508000,
    coords: [{ lon: 113.05, lat: -8.08 }, { lon: 112.6, lat: -8.9 }, { lon: 112.0, lat: -8.2 }, { lon: 113.05, lat: -8.08 }],
  };

  it("keeps only VA SIGMETs, scoped to air", async () => {
    // The forecast record ("24f") for the same cloud merges into the observed one.
    const forecast = { ...va, seriesId: "24f", coords: [{ lon: 112.5, lat: -8.5 }] };
    fetchJson.mockResolvedValueOnce([va, forecast, { ...va, hazard: "TS", seriesId: "9" }]);
    const zones = await fetchAshZones();
    expect(zones).toHaveLength(1);
    expect(zones[0]).toMatchObject({ hazardKind: "ash", modes: ["air"], access: "hazard" });
    expect(zones[0].id).toMatch(/^ash_waaa_/);
    expect(zones[0].label).toContain("MT SEMERU");
  });

  it("treats a worldwide-empty SIGMET list as an outage, but no ash as a real zero", async () => {
    fetchJson.mockResolvedValueOnce([]);
    await expect(fetchAshZones()).rejects.toThrow("no SIGMETs");
    fetchJson.mockResolvedValueOnce([{ ...va, hazard: "TURB" }]);
    await expect(fetchAshZones()).resolves.toEqual([]);
  });
});

describe("GPSJam interference", () => {
  // Seven neighbouring resolution-4 cells over the Baltic.
  const hexes = gridDisk(latLngToCell(56, 20, 4), 1);

  it("clusters heavily jammed hexes into sea-only zones", async () => {
    const day = isoDay(1);
    fetchText
      .mockResolvedValueOnce(`date,suspect,num_bad_aircraft_hexes,source\n${isoDay(2)},false,5,merged\n${day},false,5,merged\n`)
      .mockResolvedValueOnce(
        `hex,count_good_aircraft,count_bad_aircraft\n${hexes.map((h) => `${h},2,8`).join("\n")}\n8400c11ffffffff,50,0\n`,
      );
    const zones = await fetchGnssZones();
    expect(zones).toHaveLength(1);
    expect(zones[0]).toMatchObject({ hazardKind: "gnss", modes: ["sea"] });
    expect(fetchText.mock.calls[1][0]).toContain(`${day}-h3_4.csv`);
  });

  it("skips suspect days and rejects a stale manifest", async () => {
    fetchText.mockResolvedValueOnce(`date,suspect,num_bad_aircraft_hexes,source\n${isoDay(10)},false,5,merged\n${isoDay(1)},true,5,merged\n`);
    await expect(fetchGnssZones()).rejects.toThrow("days old");
  });
});

describe("NWS severe weather", () => {
  const polygon = { type: "Polygon", coordinates: [[[-100, 40], [-99, 40], [-99, 41], [-100, 41], [-100, 40]]] };

  it("keeps freight-relevant warnings and fetches zone outlines when an alert has none", async () => {
    fetchJson
      .mockResolvedValueOnce({
        features: [
          { geometry: polygon, properties: { id: "urn:oid:2.49.0.1.840.0.aaa.001.1", event: "Flash Flood Warning", areaDesc: "Kearney, NE", ends: "2026-12-06T00:00:00Z" } },
          { geometry: null, properties: { id: "urn:oid:2.49.0.1.840.0.bbb.002.1", event: "Blizzard Warning", areaDesc: "Cass", affectedZones: ["https://api.weather.gov/zones/forecast/NDZ039"] } },
          { geometry: polygon, properties: { id: "urn:oid:2.49.0.1.840.0.ccc.003.1", event: "Wind Advisory", areaDesc: "x" } },
        ],
      })
      .mockResolvedValueOnce({ geometry: polygon });
    const zones = await fetchWeatherZones();
    expect(zones.map((z) => z.hazardKind).sort()).toEqual(["flood", "weather"]);
    expect(zones.find((z) => z.hazardKind === "weather").modes).toEqual(["truck", "rail"]);
    expect(zones.find((z) => z.hazardKind === "flood").activeUntil).toBe("2026-12-06T00:00:00.000Z");
    expect(fetchJson).toHaveBeenCalledWith("https://api.weather.gov/zones/forecast/NDZ039", expect.anything());
  });

  it("rejects a malformed response", async () => {
    fetchJson.mockResolvedValueOnce({ title: "Service Unavailable" });
    await expect(fetchWeatherZones()).rejects.toThrow("Invalid NWS response");
  });
});

describe("EASA CZIB drift check", () => {
  const page = `<table>
    <tr><td>Airspace of Iran</td><td><a>CZIB-2026-04-R3</a></td><td>Active</td></tr>
    <tr><td>Airspace of Mali</td><td><a>CZIB-2017-01R21</a></td><td>Active</td></tr>
    <tr><td>Airspace of Kenya</td><td><a>CZIB-2020-01R2</a></td><td>Withdrawn</td></tr>
  </table>`;

  it("normalises revisions and reads status", () => {
    expect(czibBase("CZIB-2026-04-R3")).toBe("CZIB-2026-04");
    expect(parseCzibPage(page)).toEqual([
      { id: "CZIB-2026-04", title: "Airspace of Iran", active: true },
      { id: "CZIB-2017-01", title: "Airspace of Mali", active: true },
      { id: "CZIB-2020-01", title: "Airspace of Kenya", active: false },
    ]);
  });

  it("reports unmodelled and withdrawn bulletins as drift", async () => {
    fetchText.mockResolvedValue(page);
    const ok = await checkCzibCoverage([{ id: "iran", czib: "CZIB-2026-04" }, { id: "mali", czib: "CZIB-2017-01" }]);
    expect(ok.status).toBe("ok");
    const drift = await checkCzibCoverage([{ id: "iran", czib: "CZIB-2026-04" }, { id: "kenya", czib: "CZIB-2020-01" }]);
    expect(drift.status).toBe("drift");
    expect(drift.detail).toContain("CZIB-2017-01 (Airspace of Mali)");
    expect(drift.detail).toContain("kenya cites CZIB-2020-01");
  });

  it("throws when the page has no active bulletins at all", async () => {
    fetchText.mockResolvedValue("<html>maintenance</html>");
    await expect(checkCzibCoverage([])).rejects.toThrow("No active CZIBs");
  });
});

describe("MASIE sea ice anomaly", () => {
  const csv = (todayKm) => {
    const lines = ["MASIE title", "yyyyddd, (0) Northern_Hemisphere, (13) Baltic_Sea"];
    for (let year = 2016; year <= 2025; year++) {
      lines.push(`${year}060, 1, 100000`); // winter maximum
      lines.push(`${year}338, 1, 5000`); // early December
    }
    lines.push(`2026338, 1, ${todayKm}`);
    return lines.join("\n");
  };

  it("fires only when ice is above normal for the date", () => {
    const { rows } = parseMasie(csv(5000));
    expect(iceAnomaly(rows, ["Baltic_Sea"]).delayFactor).toBe(1);
    const heavy = iceAnomaly(parseMasie(csv(55000)).rows, ["Baltic_Sea"]);
    expect(heavy.normal).toBe(5000);
    expect(heavy.delayFactor).toBeCloseTo(1.25);
  });
});

describe("Gatun Lake", () => {
  it("is quiet above the normal level and slows Panama below it", async () => {
    fetchText.mockResolvedValueOnce(`DATE_LOG,GATUN_LAKE_LEVEL(FEET)\n${isoDay(2)},86.4\n${isoDay(1)},86.39\n`);
    await expect(fetchGatunConditions()).resolves.toEqual([]);
    fetchText.mockResolvedValueOnce(`DATE_LOG,GATUN_LAKE_LEVEL(FEET)\n${isoDay(1)},79.5\n`);
    const [condition] = await fetchGatunConditions();
    expect(condition).toMatchObject({ zoneId: "panama_canal", delayFactor: 1.2 });
  });

  it("rejects stale or implausible readings", async () => {
    fetchText.mockResolvedValueOnce(`DATE_LOG,GATUN_LAKE_LEVEL(FEET)\n${isoDay(30)},86\n`);
    await expect(fetchGatunConditions()).rejects.toThrow("days old");
    fetchText.mockResolvedValueOnce(`DATE_LOG,GATUN_LAKE_LEVEL(FEET)\n${isoDay(1)},26\n`);
    await expect(fetchGatunConditions()).rejects.toThrow("Implausible");
  });
});
