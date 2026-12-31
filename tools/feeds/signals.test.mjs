import { describe, expect, it } from "vitest";
import { contextualise, crossingReadings, DAY, flowStats, flowWarnings, queueWarnings, recordObservation, updateEpisodes } from "./signals.mjs";
import { entries, extractNotice, noticeWarnings, SOURCES } from "./operatorNotices.mjs";

const now = Date.parse("2026-12-30T12:00:00Z");
const iso = (days) => new Date(now - days * DAY).toISOString();
const series = (recent, seasonal = 20) => Array.from({ length: 400 }, (_, i) => ({
  date: iso(i).slice(0, 10), n_container: i < 7 ? recent : i < 300 ? 20 : seasonal,
}));

describe("traffic baselines and diversion", () => {
  it("requires a complete week and a move beyond both seasonal and recent noise", () => {
    expect(flowStats(series(8, 8), "n_container").trend).toBe(0);
    expect(flowStats(series(18), "n_container").trend).toBe(0);
    expect(flowStats(series(8), "n_container").trend).toBe(-1);
    const gap = series(8);
    gap[2].n_container = null;
    expect(() => flowStats(gap, "n_container")).toThrow(/Incomplete/);
  });

  it("pairs only like-for-like observations in the same published week", () => {
    const flow = (key, recent) => ({ collectedAt: iso(0), facts: { key, target: "zone", mode: "sea", metric: "n_container",
      source: "IMF PortWatch", ...flowStats(series(recent), "n_container") } });
    const rows = [flow("suez_canal", 7), flow("cape_of_good_hope", 35)];
    expect(flowWarnings(rows, now)[0].label).toMatch(/Possible diversion/);
    rows[1].facts.asOf = iso(7).slice(0, 10);
    expect(flowWarnings(rows, now)[0].label).not.toMatch(/diversion/);
    expect(flowWarnings(rows, now + 22 * DAY)).toHaveLength(0);
  });

  it("retains corrections and original detection time across refreshes", () => {
    const rows = new Map();
    const f = { metric: "calls", key: "rotterdam", asOf: "2026-12-25", recent: 14 };
    recordObservation(rows, f, iso(2));
    recordObservation(rows, f, iso(1));
    recordObservation(rows, { ...f, recent: 16 }, iso(0));
    expect([...rows.values()][0].corrections).toMatchObject([{ collectedAt: iso(2), facts: { recent: 14 } }]);
    const warn = () => ({ key: "rotterdam", kind: "flow" });
    const episodes = updateEpisodes([], [warn()], iso(2));
    const update = warn();
    updateEpisodes(episodes, [update], iso(1));
    expect(update.firstSeen).toBe(iso(2));
    expect(updateEpisodes(episodes, [], iso(0))).toMatchObject([{ endedAt: iso(0) }]);
  });

  it("never treats a missing crossing update as a zero-minute queue", () => {
    const port = { port_number: "001", border: "Canadian Border", commercial_vehicle_lanes: { maximum_lanes: "2",
      standard_lanes: { operational_status: "Update Pending", delay_minutes: "" } } };
    const [unknown] = crossingReadings([port]);
    expect(unknown.minutes).toBeNull();
    const records = [0, 7, 14, 21, 28].map((d) => ({ collectedAt: iso(d), facts: { ...unknown, minutes: d ? 12 : 90 } }));
    expect(queueWarnings(records, now)).toHaveLength(1);
    records[0].facts = unknown;
    expect(queueWarnings(records, now)).toHaveLength(0);
  });
});

describe("operator intelligence", () => {
  const source = (name) => SOURCES.find((s) => s.name === name);
  const notice = (name, title, days = 0) => extractNotice(source(name), { title, date: iso(days), url: "/advisory" })
    .map((facts) => ({ facts, collectedAt: iso(0) }));

  it("reads Dutch customs status changes without announcing a port closure", () => {
    const item = entries(source("Dutch Customs"), `<rss><channel><item><title>Vervoer (NCTS fase 6) is beperkt beschikbaar</title>
      <pubDate>${iso(0)}</pubDate><link>https://nh.douane.nl/advisory</link></item></channel></rss>`)[0];
    const result = extractNotice(source("Dutch Customs"), item);
    expect(result[0]).toMatchObject({ service: "transit", national: true, restored: false });
    expect(notice("Dutch Customs", "Vervoer (NCTS fase 6) is (weer) beschikbaar")[0].facts.restored).toBe(true);
  });

  it("counts a publisher once, keeps contrary evidence and distinguishes a reversal from lost coverage", () => {
    const items = notice("Rotterdam PIN", "Capacity Arrangement Boluda Tugboats - Activate", 0.3);
    const ten = Array(10).fill(items).flat();
    expect(noticeWarnings(ten, now)[0].evidence).toHaveLength(1);
    const reversed = [...ten, ...notice("Rotterdam PIN", "Capacity Arrangement Boluda Tugboats - De-activate")];
    expect(noticeWarnings(reversed, now)).toHaveLength(0);
    const independent = notice("Unifeeder", "Rotterdam Capacity Arrangement Boluda Tugboats");
    expect(noticeWarnings([...reversed, ...independent], now)[0].evidence).toHaveLength(2);
    expect(noticeWarnings(ten, now + DAY)).toHaveLength(0);
  });

  it("identifies named cargo, direction, dates and a seasonal counter-explanation", () => {
    const rows = notice("Unifeeder", "Seasonal blank sailing Rotterdam containers export effective 2027-01-04");
    expect(rows[0].facts).toMatchObject({ cargo: "containers", direction: "outbound", effective: "2027-01-04" });
    expect(noticeWarnings(rows, now)[0].alternative).toContain("seasonal");
    expect(notice("ProRail", "Geen staking in Rotterdam")).toEqual([]);
  });

  it("does not use pre-notice vessel traffic as corroboration", () => {
    const warnings = noticeWarnings(notice("Rotterdam PIN", "Capacity Arrangement Boluda Tugboats - Activate"), now);
    const facts = { key: "rotterdam", mode: "sea", metric: "portcalls_container", asOf: iso(6).slice(0, 10), trend: -1 };
    expect(contextualise(warnings, [{ facts }], now)[0].alternative).toContain("cannot corroborate");
    facts.asOf = iso(0).slice(0, 10);
    expect(contextualise(warnings, [{ facts }], now)[0].alternative).toContain("unusually low");
  });
});
