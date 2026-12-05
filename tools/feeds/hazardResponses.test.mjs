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

  it("falls back to the next satellite when one returns header-only data", async () => {
    vi.stubEnv("FIRMS_API_KEY", "test-placeholder");
    const header = "latitude,longitude,confidence,frp\n";
    const rows = Array.from({ length: 10 }, (_, i) => `10.0${i},20.0${i},h,5`).join("\n");
    fetchText.mockResolvedValueOnce(header).mockResolvedValueOnce(header + rows);
    await expect(fetchWildfireZones()).resolves.toHaveLength(1);
    expect(fetchText).toHaveBeenCalledTimes(2);
    expect(fetchText.mock.calls[1][0]).toContain("VIIRS_NOAA20_NRT");
  });

  it("treats header-only data from every satellite as an outage, and rejects an error body", async () => {
    vi.stubEnv("FIRMS_API_KEY", "test-placeholder");
    fetchText.mockResolvedValue("latitude,longitude,confidence,frp\n");
    await expect(fetchWildfireZones()).rejects.toThrow("no detections worldwide");
    fetchText.mockReset();
    fetchText.mockResolvedValueOnce("Invalid request");
    await expect(fetchWildfireZones()).rejects.toThrow("Invalid FIRMS response");
  });
});