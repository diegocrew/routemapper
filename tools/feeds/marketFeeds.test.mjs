import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchJson, fetchText } from "../lib/http.mjs";
import { chokepointConditions, fetchChokepointReadings } from "./portwatch.mjs";
import { dwellFactor, fetchPortActivity, matchPorts } from "./portActivity.mjs";
import { decodeIncidents, fetchShipAttackZones } from "./ukmto.mjs";
import { fetchTravelAdvisories, normaliseCountry, parseCanadaAdvisories, parseStateAdvisories } from "./travelAdvisories.mjs";
import { fetchMarketSeries, eurPerLitre, parseEcb, parseEiaDaily, parseEiaWeekly, parseSse } from "./marketRates.mjs";

vi.mock("../lib/http.mjs", () => ({ fetchJson: vi.fn(), fetchText: vi.fn() }));
afterEach(() => vi.resetAllMocks());

const NOW = new Date("2026-12-19T12:00:00Z");
const reading = (over) => ({ zoneId: "hormuz", name: "Strait of Hormuz", asOf: "2026-12-13", recent: 1, baseline: 61, daily: [1], ...over });

describe("PortWatch chokepoints", () => {
  it("slows a collapsed strait, up to the cap", () => {
    expect(chokepointConditions([reading({})], NOW)).toMatchObject([{ zoneId: "hormuz", delayFactor: 2 }]);
  });

  it("ignores normal, very quiet and out-of-date readings", () => {
    const readings = [reading({ recent: 55 }), reading({ baseline: 5 }), reading({ asOf: "2026-11-01" })];
    expect(chokepointConditions(readings, NOW)).toEqual([]);
  });

  it("keeps the previous reading, with its own date, when a query is refused", async () => {
    // ArcGIS reports a spent quota as HTTP 200 with an error body.
    fetchJson.mockResolvedValue({ error: { code: 429 } });
    expect(await fetchChokepointReadings([reading({ asOf: "2026-12-01" })])).toEqual([reading({ asOf: "2026-12-01" })]);
  });
});

describe("port activity", () => {
  it("needs a change both large and beyond chance", () => {
    expect(dwellFactor(4, 17)).toBe(2);
    expect(dwellFactor(70, 108)).toBeCloseTo(1.54);
    expect(dwellFactor(150, 100)).toBe(1.25);
    expect(dwellFactor(90, 100)).toBe(1);
    expect(dwellFactor(2.6, 4)).toBe(1); // -35%, but within noise at four calls a day
    expect(dwellFactor(0, 1)).toBe(1);
  });

  it("matches the busiest port nearby rather than the nearest", () => {
    const ports = [
      { portid: "terminal", lat: 10, lon: 10, vessel_count_total: 20 },
      { portid: "main", lat: 10.2, lon: 10, vessel_count_total: 5000 },
      { portid: "far", lat: 12, lon: 10, vessel_count_total: 90000 },
    ];
    const matches = matchPorts([{ id: "here", lat: 10, lon: 10 }, { id: "nowhere", lat: -40, lon: 0 }], ports);
    expect(matches.get("here").portid).toBe("main");
    expect(matches.has("nowhere")).toBe(false);
  });

  it("slows a port named in an active disruption even at normal volume", async () => {
    const rows = (list) => ({ features: list.map((attributes) => ({ attributes })) });
    fetchJson.mockImplementation(async (url) => {
      if (url.includes("ports_database")) return rows([{ portid: "port1", portname: "Here", lat: 0, lon: 0, vessel_count_total: 9 }]);
      if (url.includes("disruptions")) return rows([{ eventname: "Cyclone X", affectedports: "port11, port1" }]);
      if (url.includes("outStatistics")) return rows([{ portid: "port1", mean_calls: 10 }]);
      return rows(Array.from({ length: 7 }, (_, i) => ({ portid: "port1", date: `2026-12-0${i + 1}`, portcalls: 10 })));
    });
    const { asOf, ports } = await fetchPortActivity([{ id: "here", lat: 0, lon: 0 }], NOW);
    expect(asOf).toBe("2026-12-07");
    expect(ports[0]).toMatchObject({ nodeId: "here", recent: 10, dwellFactor: 1.25 });
    expect(ports[0].label).toContain("Cyclone X");
  });
});

describe("UKMTO ship attacks", () => {
  const strings = ["UKMTO-1", "UKMTO-2", "UKMTO-3", "Attack", "Suspicious Activity", "Strait of Hormuz"];
  const daysAgo = (n) => NOW.getTime() / 1000 - n * 86_400;
  const table = (rows, built = daysAgo(0)) => ({
    built, s: strings, t: { c: ["id", "type", "lat", "lon", "ts", "place"], k: [0, 1, 5], r: rows },
  });

  it("decodes interned columns", () => {
    expect(decodeIncidents(table([[0, 3, 26, 56, 5, 5]]))[0]).toEqual({
      id: "UKMTO-1", type: "Attack", lat: 26, lon: 56, ts: 5, place: "Strait of Hormuz",
    });
  });

  it("merges neighbouring attacks into one zone that expires 30 days after the latest", async () => {
    fetchJson.mockResolvedValueOnce(table([[0, 3, 26.3, 56.4, daysAgo(1), 5], [1, 3, 26.4, 56.5, daysAgo(5), 5]]));
    const zones = await fetchShipAttackZones(NOW);
    expect(zones).toHaveLength(1);
    expect(zones[0]).toMatchObject({ id: "ukmto_1", hazardKind: "shipattack", modes: ["sea"], access: "hazard" });
    expect(zones[0].activeUntil.slice(0, 10)).toBe("2027-01-17");
  });

  it("drops sightings, old reports and positions outside the area", async () => {
    fetchJson.mockResolvedValueOnce(
      table([[0, 4, 26, 56, daysAgo(1), 5], [1, 3, 26, 56, daysAgo(40), 5], [2, 3, 28.25, 5.04, daysAgo(1), 5]]),
    );
    expect(await fetchShipAttackZones(NOW)).toEqual([]);
  });

  it("treats a stopped or empty table as an outage", async () => {
    fetchJson.mockResolvedValueOnce(table([[0, 3, 26, 56, daysAgo(9), 5]], daysAgo(9)));
    await expect(fetchShipAttackZones(NOW)).rejects.toThrow("out of date");
    fetchJson.mockResolvedValueOnce(table([]));
    await expect(fetchShipAttackZones(NOW)).rejects.toThrow("no incidents");
  });
});

describe("travel advisories", () => {
  const item = (title) => `<item>\n<title>${title}</title></item>`;

  it("reads both formats under this repo's country names", () => {
    const state = parseStateAdvisories(
      item("Burma - Level 4: Do Not Travel") + item("Côte d’Ivoire - Level 3: Reconsider Travel") + item("France - Level 2: x"),
    );
    expect([...state]).toEqual([["myanmar", 1], ["ivory coast", 0.5], ["france", 0]]);
    const canada = parseCanadaAdvisories({
      data: { CD: { "advisory-state": 3, eng: { name: "Democratic Republic of Congo (Kinshasa)" } } },
    });
    expect(canada.get(normaliseCountry("DR Congo"))).toBe(1);
  });

  it("averages the governments that answered, and fails if none did", async () => {
    const names = Array.from({ length: 120 }, (_, i) => `Country${i}`);
    const xml = names.map((n) => item(`${n} - Level 4: Do Not Travel`)).join("");
    const json = { data: Object.fromEntries(names.map((n) => [n, { "advisory-state": 2, eng: { name: n } }])) };
    fetchText.mockResolvedValueOnce(xml);
    fetchJson.mockResolvedValueOnce(json);
    expect((await fetchTravelAdvisories()).get("country1")).toBe(0.75);
    fetchText.mockResolvedValueOnce("<html>blocked</html>");
    fetchJson.mockResolvedValueOnce(json);
    expect((await fetchTravelAdvisories()).get("country1")).toBe(0.5);
    fetchText.mockRejectedValueOnce(new Error("down"));
    fetchJson.mockRejectedValueOnce(new Error("down"));
    await expect(fetchTravelAdvisories()).rejects.toThrow("no advisory source");
  });
});

describe("market prices", () => {
  const row = (...cells) => `<tr>${cells.map((c) => `<td class='B3'>${c}&nbsp;</td>`).join("")}</tr>`;

  it("takes the last published price from each EIA table", () => {
    const weekly = row("&nbsp;2026-Nov", "11/30", "5.474") + row("&nbsp;2026-Dec", "12/07", "5.286", "12/14", "5.015", "", "");
    expect(parseEiaWeekly(weekly)).toEqual({ value: 5.015, observedAt: "2026-12-14" });
    const daily =
      row("2026 Nov-30 to Dec- 4", "3.2", "3.3", "3.2", "3.1", "3.0") + row("2026 Dec-14 to Dec-18", "2.740", "2.712", "", "", "");
    expect(parseEiaDaily(daily)).toEqual({ value: 2.712, observedAt: "2026-12-15" });
    expect(() => parseEiaWeekly("<html></html>")).toThrow("no prices");
  });

  it("converts dollars per gallon to euros per litre at the ECB rate", async () => {
    const ecb = "KEY,FREQ,TIME_PERIOD,OBS_VALUE\nEXR.D.USD.EUR.SP00.A,D,2026-12-18,1.25\n";
    expect(parseEcb(ecb)).toEqual({ value: 1.25, observedAt: "2026-12-18" });
    expect(eurPerLitre(3.785411784 * 1.25, 1.25)).toBe(1);
    fetchJson.mockRejectedValue(new Error("down"));
    fetchText.mockImplementation(async (url) => (url.includes("ecb") ? ecb : row("2026-Dec", "12/14", "4.7318") + row("2026 Dec-14 to Dec-18", "2.3659")));
    const series = await fetchMarketSeries([]);
    expect(series.map((s) => [s.id, s.value, s.unit])).toEqual([["eurusd", 1.25, "$/€"], ["diesel", 1, "€/L"], ["jet", 0.5, "€/L"]]);
  });

  it("reads the SSE composite, and keeps the last price of a series that fails", async () => {
    const sse = {
      data: { currentDate: "2026-12-18", lineDataList: [{ properties: { lineName_EN: "COMPOSITE INDEX" }, currentContent: 1889.1 }] },
    };
    expect(parseSse(sse)).toEqual({ value: 1889.1, observedAt: "2026-12-18" });
    fetchJson.mockResolvedValueOnce(sse);
    fetchText.mockRejectedValue(new Error("down"));
    const series = await fetchMarketSeries([{ id: "diesel", value: 4, observedAt: "2026-12-01" }]);
    expect(series.map((s) => [s.id, s.value])).toEqual([["ccfi", 1889.1], ["diesel", 4]]);
  });
});
