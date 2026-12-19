import { describe, expect, it, vi } from "vitest";
import { createFormat, DEFAULT_SETTINGS, loadSettings, localiseText, saveSettings } from "./settings";

const metric = createFormat({ currency: "EUR", units: "metric" }, 1.1, 1.0);
const imperial = createFormat({ currency: "USD", units: "imperial" }, 1.1, 1.0);

describe("display settings", () => {
  it("shows the model's own units by default", () => {
    expect(DEFAULT_SETTINGS).toEqual({ currency: "EUR", units: "metric" });
    expect(metric.price(metric.toCurrency(1234.4))).toBe("€1,234");
    expect(metric.distance(1609.344)).toBe("1,609 km");
    expect(metric.fuel(1.2)).toBe("€1.20/L");
    expect(metric.weight(20)).toBe(20);
    expect(metric.againstReference(1.3)).toBe(1.3);
  });

  it("converts currency and units independently", () => {
    expect(imperial.price(imperial.toCurrency(1000))).toBe("$1,100");
    expect(imperial.distance(1609.344)).toBe("1,000 mi");
    expect(imperial.fuel(1)).toBe("$4.16/gal");
    expect(imperial.againstReference(1)).toBeCloseTo(1.1);
    const dollarsMetric = createFormat({ currency: "USD", units: "metric" }, 1.1, 1.0);
    expect(dollarsMetric.fuel(1)).toBe("$1.10/L");
    expect(dollarsMetric.distance(10)).toBe("10 km");
  });

  it("keeps a typed weight when it is converted there and back", () => {
    expect(imperial.weight(imperial.toTonnes(22))).toBe(22);
    expect(imperial.toTonnes(22)).toBeCloseTo(19.958);
  });

  it("converts measurements inside labels", () => {
    expect(localiseText("M5.5 earthquake — 56 km S of Champerico", "imperial")).toBe("M5.5 earthquake — 34.8 mi S of Champerico");
    expect(localiseText("2Africa, 45,000 km, ready", "imperial")).toBe("2Africa, 27,962 mi, ready");
    expect(localiseText("Warsaw · 1520→1435 mm", "imperial")).toBe("Warsaw · 59.8→56.5 in");
    expect(localiseText("Baltic Sea: 150k km² of sea ice", "imperial")).toBe("Baltic Sea: 57.9k sq mi of sea ice");
    expect(localiseText("Gatun Lake at 24.4 m (2026-12-18)", "imperial")).toBe("Gatun Lake at 80.1 ft (2026-12-18)");
    expect(localiseText("Warning — Mountains Above 3000 ft", "metric")).toBe("Warning — Mountains Above 914 m");
    expect(localiseText("56 km S of Champerico", "metric")).toBe("56 km S of Champerico");
  });

  it("never rewords an official navigational warning", () => {
    const warning = "NAVAREA IV warning — KEEP 10 km CLEAR";
    expect(localiseText(warning, "imperial")).toBe(warning);
  });

  it("remembers the choice, and survives bad or blocked storage", () => {
    let stored: string | null = null;
    vi.stubGlobal("localStorage", { getItem: () => stored, setItem: (_: string, value: string) => { stored = value; } });
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    saveSettings({ currency: "USD", units: "imperial" });
    expect(loadSettings()).toEqual({ currency: "USD", units: "imperial" });
    stored = '{"currency":"GBP"';
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    const blocked = () => { throw new Error("denied"); };
    vi.stubGlobal("localStorage", { getItem: blocked, setItem: blocked });
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(() => saveSettings(DEFAULT_SETTINGS)).not.toThrow();
    vi.unstubAllGlobals();
  });
});
