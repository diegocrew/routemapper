import { describe, expect, it, vi } from "vitest";
import { refreshSource } from "./refreshSource.mjs";

const now = "2026-09-10T12:00:00.000Z";
const previousZones = [{ id: "fire_test", detectedAt: "2026-09-10T06:00:00.000Z" }, { id: "quake_other" }];
const options = { id: "firms", label: "NASA FIRMS", prefix: "fire_", previousZones, now };
const failedFetch = async () => { throw new Error("Unavailable"); };

describe("source refresh retention", () => {
  it("clears previous zones on a successful empty response", async () => {
    const result = await refreshSource({ ...options, fetchZones: async () => [] });
    expect(result.zones).toEqual([]);
    expect(result.status.status).toBe("ok");
    expect(result.status.lastSuccessAt).toBe(now);
  });

  it("retains only the failed source within a bounded window", async () => {
    const result = await refreshSource({ ...options, fetchZones: failedFetch });
    expect(result.zones).toEqual([{ ...previousZones[0], activeUntil: "2026-09-11T06:00:00.000Z" }]);
    expect(result.status.status).toBe("stale");
    const repeated = await refreshSource({ ...options, fetchZones: failedFetch, previousZones: result.zones, previousStatus: result.status, now: "2026-09-11T07:00:00.000Z" });
    expect(repeated.zones).toEqual([]);
    expect(repeated.status.status).toBe("unavailable");
  });

  it("stops calling an end a forecast once the retention limit cuts it short", async () => {
    const zone = (id, activeUntil) => ({ id, detectedAt: "2026-09-10T06:00:00.000Z", activeUntil, endsByForecast: true });
    const { zones } = await refreshSource({ ...options, fetchZones: failedFetch, previousZones: [
      zone("fire_short", "2026-09-10T18:00:00.000Z"), zone("fire_long", "2026-09-14T00:00:00.000Z"),
    ] });
    expect(zones.map((z) => z.endsByForecast)).toEqual([true, undefined]);
  });

  describe("impossible windows", () => {
    const zone = (id, activeFrom, activeUntil) => ({ id, detectedAt: "2026-09-10T06:00:00.000Z", activeFrom, activeUntil });
    // The limit for a source last seen at 06:00 on the 10th is 06:00 on the 11th.
    const now0h = zone("fire_0h", "2026-09-10T06:00:00.000Z", "2026-09-11T06:00:00.000Z");
    const cut = zone("fire_cut", "2026-09-11T00:00:00.000Z", "2026-09-12T00:00:00.000Z");
    const empty = zone("fire_empty", "2026-09-11T06:00:00.000Z", "2026-09-12T06:00:00.000Z");
    const inverted = zone("fire_inverted", "2026-09-12T00:00:00.000Z", "2026-09-13T00:00:00.000Z");

    it("drops retained forecasts that start at or after the limit, and counts only the rest", async () => {
      const { zones, status } = await refreshSource({ ...options, fetchZones: failedFetch, previousZones: [now0h, cut, empty, inverted] });
      expect(zones.map((z) => [z.id, z.activeUntil])).toEqual([
        ["fire_0h", "2026-09-11T06:00:00.000Z"], ["fire_cut", "2026-09-11T06:00:00.000Z"],
      ]);
      expect(status).toMatchObject({ status: "stale", retainedZones: 2, expiresAt: "2026-09-11T06:00:00.000Z" });
    });

    it("is unavailable when no retained forecast survives", async () => {
      const { zones, status } = await refreshSource({ ...options, fetchZones: failedFetch, previousZones: [empty, inverted] });
      expect(zones).toEqual([]);
      expect(status).toMatchObject({ status: "unavailable", retainedZones: 0, expiresAt: null });
    });

    it("drops them from a fresh response without failing it", async () => {
      vi.spyOn(console, "warn").mockImplementation(() => {});
      const backwards = zone("fire_backwards", "2026-09-12T00:00:00.000Z", "2026-09-11T00:00:00.000Z");
      const { zones, status } = await refreshSource({ ...options, fetchZones: async () => [cut, backwards, zone("fire_garbled", undefined, "soon")] });
      expect(zones.map((z) => z.id)).toEqual(["fire_cut"]);
      expect(status.status).toBe("ok");
    });
  });

  it("does not retain expired forecasts or undated observations", async () => {
    const result = await refreshSource({ ...options, fetchZones: failedFetch, previousZones: [
      { ...previousZones[0], activeUntil: "2026-09-10T11:00:00.000Z" },
      { id: "fire_undated" },
    ] });
    expect(result.zones).toEqual([]);
  });

  describe("when only some items fail", () => {
    const storm = (id, activeUntil) => ({ id, detectedAt: "2026-09-10T06:00:00.000Z", activeUntil });
    const before = [storm("jtwc_wp01_0h", "2026-09-13T00:00:00.000Z"), storm("jtwc_wp02_0h", "2026-09-13T00:00:00.000Z"), storm("jtwc_wp03_0h", "2026-09-13T00:00:00.000Z")];
    const partial = async () => ({ zones: [storm("jtwc_wp01_0h", "2026-09-14T00:00:00.000Z")], failures: [{ prefix: "jtwc_wp02_", error: "wp02: Unreadable" }] });
    const jtwc = { id: "jtwc", label: "JTWC", prefix: "jtwc_", fetchZones: partial, previousStatus: { lastSuccessAt: "2026-09-10T06:00:00.000Z" } };

    it("refreshes the rest, retains the failed item and drops what is gone", async () => {
      const { zones, status } = await refreshSource({ ...jtwc, previousZones: before, now });
      expect(zones.map((z) => [z.id, z.activeUntil])).toEqual([
        ["jtwc_wp01_0h", "2026-09-14T00:00:00.000Z"], ["jtwc_wp02_0h", "2026-09-11T06:00:00.000Z"],
      ]);
      expect(status).toMatchObject({ status: "partial", lastSuccessAt: now, retainedZones: 1, error: "wp02: Unreadable" });
    });

    it("does not extend the 24-hour limit when partial runs repeat", async () => {
      const first = await refreshSource({ ...jtwc, previousZones: before, now });
      const second = await refreshSource({ ...jtwc, previousZones: first.zones, previousStatus: first.status, now: "2026-09-11T00:00:00.000Z" });
      expect(second.zones.find((z) => z.id === "jtwc_wp02_0h").activeUntil).toBe("2026-09-11T06:00:00.000Z");
      const third = await refreshSource({ ...jtwc, previousZones: second.zones, previousStatus: second.status, now: "2026-09-11T06:00:00.000Z" });
      expect(third.zones.map((z) => z.id)).toEqual(["jtwc_wp01_0h"]);
      expect(third.status.status).toBe("partial");
    });
  });

  it("expires fresh observations but preserves forecast windows", async () => {
    const result = await refreshSource({ ...options, fetchZones: async () => [previousZones[0], { id: "fire_forecast", activeUntil: "2026-09-10T18:00:00.000Z" }] });
    expect(result.zones[0].activeUntil).toBe("2026-09-11T12:00:00.000Z");
    expect(result.zones[1].activeUntil).toBe("2026-09-10T18:00:00.000Z");
  });
});