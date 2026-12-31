import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchJson, fetchText } from "../lib/http.mjs";
import { fetchEarthquakeZones } from "./usgs.mjs";
import { fetchGdacsZones } from "./gdacs.mjs";
import { fetchStormZones } from "./nhc.mjs";
import { fetchNavWarningZones } from "./nga.mjs";
import { fetchWildfireZones } from "./firms.mjs";

vi.mock("../lib/http.mjs", () => ({ fetchJson: vi.fn(), fetchText: vi.fn() }));
afterEach(() => { vi.resetAllMocks(); vi.unstubAllEnvs(); });

describe("hazard feed response contracts", () => {
  it.each([
    ["USGS", fetchEarthquakeZones, { features: [] }],
    ["GDACS", fetchGdacsZones, { features: [] }],
    ["NHC", fetchStormZones, { activeStorms: [] }],
    ["NGA", fetchNavWarningZones, { "broadcast-warn": [] }],
  ])("distinguishes an empty %s response from an error payload", async (_name, fetchZones, empty) => {
    fetchJson.mockResolvedValueOnce(empty).mockResolvedValueOnce({ error: "Unavailable" });
    await expect(fetchZones()).resolves.toEqual([]);
    await expect(fetchZones()).rejects.toThrow();
  });

  it("treats missing FIRMS credentials as unavailable", async () => {
    vi.stubEnv("FIRMS_API_KEY", "");
    await expect(fetchWildfireZones()).rejects.toThrow("FIRMS_API_KEY");
    expect(fetchText).not.toHaveBeenCalled();
  });

  it("maps current high-alert GDACS wildfires to land modes only", async () => {
    fetchJson.mockResolvedValueOnce({ features: [true, false].map((iscurrent) => ({
      properties: { eventtype: "WF", alertlevel: "Orange", eventid: 10, iscurrent }, geometry: { coordinates: [20, 30] },
    })) });
    await expect(fetchGdacsZones()).resolves.toMatchObject([{ hazardKind: "wildfire", modes: ["truck", "rail"] }]);
  });

  it("falls back to the next satellite when one returns header-only data", async () => {
    vi.stubEnv("FIRMS_API_KEY", "test-placeholder");
    const header = "latitude,longitude,confidence,frp\n";
    const rows = Array.from({ length: 10 }, (_, i) => `10.0${i},20.0${i},h,5`).join("\n");
    fetchText.mockResolvedValueOnce(header).mockResolvedValueOnce(header + rows);
    await expect(fetchWildfireZones()).resolves.toHaveLength(1);
    expect(fetchText).toHaveBeenCalledTimes(2);
    expect(fetchText.mock.calls[1][0]).toContain("VIIRS_NOAA20_NRT");
  });

  it.each([
    ["an HTTP failure", () => fetchText.mockRejectedValueOnce(new Error("503 Service Unavailable"))],
    ["an unreadable answer", () => fetchText.mockResolvedValueOnce("<html>maintenance</html>")],
  ])("tries the next satellite after %s", async (_name, breakFirst) => {
    vi.stubEnv("FIRMS_API_KEY", "test-placeholder");
    breakFirst();
    const rows = Array.from({ length: 10 }, (_, i) => `10.0${i},20.0${i},h,5`).join("\n");
    fetchText.mockResolvedValueOnce(`latitude,longitude,confidence,frp\n${rows}`);
    await expect(fetchWildfireZones()).resolves.toHaveLength(1);
    expect(fetchText).toHaveBeenCalledTimes(2);
  });

  it("does not ask the second satellite when the first answers with only weak detections", async () => {
    vi.stubEnv("FIRMS_API_KEY", "test-placeholder");
    fetchText.mockResolvedValueOnce("latitude,longitude,confidence,frp\n10,20,l,5\n");
    await expect(fetchWildfireZones()).resolves.toEqual([]);
    expect(fetchText).toHaveBeenCalledTimes(1);
  });

  it("names both failures when neither satellite is usable", async () => {
    vi.stubEnv("FIRMS_API_KEY", "test-placeholder");
    fetchText.mockRejectedValueOnce(new Error("503 Service Unavailable")).mockResolvedValueOnce("latitude,longitude,confidence,frp\n");
    await expect(fetchWildfireZones()).rejects.toThrow("VIIRS_NOAA21_NRT: 503 Service Unavailable; VIIRS_NOAA20_NRT: no detections worldwide");
  });

  it("treats header-only data from every satellite as an outage, and rejects an error body", async () => {
    vi.stubEnv("FIRMS_API_KEY", "test-placeholder");
    fetchText.mockResolvedValue("latitude,longitude,confidence,frp\n");
    await expect(fetchWildfireZones()).rejects.toThrow("no detections worldwide");
    fetchText.mockReset();
    fetchText.mockResolvedValue("Invalid request");
    await expect(fetchWildfireZones()).rejects.toThrow("Invalid FIRMS response");
  });
});