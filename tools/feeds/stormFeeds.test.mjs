import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchText } from "../lib/http.mjs";
import { haversineKm } from "../lib/sphere.mjs";
import { notABase } from "../lib/baseStatus.mjs";
import { dropDuplicateCyclones, fetchJtwcZones, parseJtwcWarning } from "./jtwc.mjs";
import { fetchTsunamiZones } from "./tsunami.mjs";

vi.mock("../lib/http.mjs", () => ({ fetchJson: vi.fn(), fetchText: vi.fn() }));
afterEach(() => vi.resetAllMocks());

// Abridged from a real bulletin: Typhoon Bang-lang, 29 August 2026.
const BULLETIN = `WTPN33 PGTW 291500
SUBJ/TYPHOON 20W (BANG-LANG) WARNING NR 014//
   WARNING POSITION:
   291200Z --- NEAR 25.3N 168.6E
     MOVEMENT PAST SIX HOURS - 010 DEGREES AT 13 KTS
   PRESENT WIND DISTRIBUTION:
   MAX SUSTAINED WINDS - 075 KT, GUSTS 090 KT
    ---
   FORECASTS:
   12 HRS, VALID AT:
   300000Z --- 29.2N 168.5E
   MAX SUSTAINED WINDS - 065 KT, GUSTS 080 KT
   VECTOR TO 24 HR POSIT: 340 DEG/ 15 KTS
    ---
   24 HRS, VALID AT:
   301200Z --- 32.1N 167.4E
   MAX SUSTAINED WINDS - 055 KT, GUSTS 070 KT
    ---
   EXTENDED OUTLOOK:
   48 HRS, VALID AT:
   311200Z --- 36.4N 166.0E
   MAX SUSTAINED WINDS - 035 KT, GUSTS 045 KT`;
// Abridged from a real bulletin: Invest 94P, 21 December 2026. It took the whole feed down.
const FORMATION_ALERT = `WTPS21 PGTW 210800
MSGID/GENADMIN/JOINT TYPHOON WRNCEN PEARL HARBOR HI//
SUBJ/TROPICAL CYCLONE FORMATION ALERT(INVEST 94P)//
RMKS/
1. FORMATION OF A SIGNIFICANT TROPICAL CYCLONE IS POSSIBLE WITHIN
120 NM EITHER SIDE OF A LINE FROM 9.1S 147.3W TO 11.5S 147.1W
WITHIN THE NEXT 12 TO 24 HOURS. AVAILABLE DATA DOES NOT JUSTIFY
ISSUANCE OF NUMBERED TROPICAL CYCLONE WARNINGS AT THIS TIME.`;
const NOW = new Date("2026-08-29T15:00:00Z");
const RSS = "<title>JTWC FEED</title> products/wp2026web.txt products/wp2026web.txt products/ep1726web.txt";

describe("JTWC cyclones", () => {
  it("reads position, wind and forecasts from a real warning", () => {
    const { name, points } = parseJtwcWarning(BULLETIN, NOW);
    expect(name).toBe("TYPHOON 20W (BANG-LANG)");
    expect(points.map((p) => [p.leadH, p.lat, p.lon, p.windKt])).toEqual([
      [0, 25.3, 168.6, 75], [12, 29.2, 168.5, 65], [24, 32.1, 167.4, 55], [48, 36.4, 166, 35],
    ]);
    expect(new Date(points[2].at).toISOString()).toBe("2026-08-30T12:00:00.000Z");
  });

  it("reads southern and western hemispheres, and dates across a month end", () => {
    const text = BULLETIN.replace("291200Z --- NEAR 25.3N 168.6E", "311800Z --- NEAR 12.5S 170.2W");
    const [now] = parseJtwcWarning(text, new Date("2026-09-01T02:00:00Z")).points;
    expect(now).toMatchObject({ lat: -12.5, lon: -170.2 });
    expect(new Date(now.at).toISOString()).toBe("2026-08-31T18:00:00.000Z");
  });

  it("makes one zone per step, each valid until the next, and leaves NHC's storms alone", async () => {
    fetchText.mockResolvedValueOnce(RSS).mockResolvedValueOnce(BULLETIN);
    const { zones, failures } = await fetchJtwcZones(NOW);
    expect(failures).toEqual([]);
    expect(fetchText).toHaveBeenCalledTimes(2);
    expect(zones.map((z) => z.id)).toEqual(["jtwc_wp2026_0h", "jtwc_wp2026_24h", "jtwc_wp2026_48h"]);
    expect(zones[0]).toMatchObject({ hazardKind: "cyclone", label: "Typhoon 20W (Bang-Lang) (75 kt)", activeUntil: "2026-08-30T12:00:00.000Z" });
    expect(zones[1].forecast).toBe(true);
    expect(zones.map((z) => z.endsByForecast)).toEqual([true, true, undefined]);
  });

  it("drops a storm's leftover final warning, and treats a page that is not the feed as an outage", async () => {
    fetchText.mockResolvedValueOnce(RSS).mockResolvedValueOnce(BULLETIN);
    expect(await fetchJtwcZones(new Date("2026-09-02T00:00:00Z"))).toEqual({ zones: [], failures: [] });
    fetchText.mockResolvedValueOnce("<html>maintenance</html>");
    await expect(fetchJtwcZones(NOW)).rejects.toThrow("Invalid JTWC");
  });

  const feed = (bulletins) => fetchText.mockImplementation(async (url) => {
    if (url.endsWith(".rss")) return `JTWC FEED ${Object.keys(bulletins).map((id) => `products/${id}web.txt`).join(" ")}`;
    const text = bulletins[/products\/(\w+)web/.exec(url)[1]];
    if (text instanceof Error) throw text;
    return text;
  });

  it("reads a formation alert, or no bulletins at all, as a quiet feed", async () => {
    feed({ sh9427: FORMATION_ALERT });
    expect(await fetchJtwcZones(NOW)).toEqual({ zones: [], failures: [] });
    feed({});
    expect(await fetchJtwcZones(NOW)).toEqual({ zones: [], failures: [] });
  });

  it("still reads a warning whose remarks mention an earlier formation alert", async () => {
    feed({ wp2026: `${BULLETIN}\nREMARKS: SUPERSEDES TROPICAL CYCLONE FORMATION ALERT 281200Z.` });
    expect((await fetchJtwcZones(NOW)).zones).toHaveLength(3);
  });

  it("keeps the readable storms when another bulletin is broken", async () => {
    feed({ wp2026: BULLETIN, wp2126: "garbled", wp2226: new Error("503"), sh9427: FORMATION_ALERT });
    const { zones, failures } = await fetchJtwcZones(NOW);
    expect(zones).toHaveLength(3);
    expect(failures).toEqual([
      { prefix: "jtwc_wp2126_", error: "wp2126: Unreadable JTWC warning" }, { prefix: "jtwc_wp2226_", error: "wp2226: 503" },
    ]);
  });

  it("is an outage, not a quiet day, when every warning is broken", async () => {
    feed({ wp2126: "garbled", sh9427: FORMATION_ALERT });
    await expect(fetchJtwcZones(NOW)).rejects.toThrow("wp2126: Unreadable JTWC warning");
  });

  it("keeps one zone where GDACS reports the same storm", () => {
    const zone = (id, center) => ({ id, hazardKind: "cyclone", center });
    const kept = dropDuplicateCyclones(
      [zone("jtwc_wp2026_0h", [168.6, 25.3]), zone("gdacs_tc_1", [168, 25]), zone("gdacs_tc_2", [60, -15]), zone("gdacs_fl_3", [168, 25])],
      haversineKm,
    );
    expect(kept.map((z) => z.id)).toEqual(["jtwc_wp2026_0h", "gdacs_tc_2", "gdacs_fl_3"]);
  });
});

describe("tsunami bulletins", () => {
  const now = new Date("2026-12-18T14:00:00Z");
  const feed = (category, lat = "43.8", updated = "2026-12-18T13:05:56Z") => `<feed xmlns="x"><entry><title>near the Kuril Islands</title>
    <updated>${updated}</updated><geo:lat>${lat}</geo:lat><geo:long>147.7</geo:long>
    <strong>Category:</strong> ${category}<br/><strong>Preliminary Magnitude: </strong>7.2(Mwp)<br/></entry></feed>`;

  it("ignores information statements and expired warnings", async () => {
    fetchText.mockResolvedValueOnce(feed("Information")).mockResolvedValueOnce(feed("Warning", "43.8", "2026-12-16T13:00:00Z"));
    expect(await fetchTsunamiZones(now)).toEqual([]);
  });

  it("merges both centres' reports of one earthquake, keeping the more serious", async () => {
    fetchText.mockResolvedValueOnce(feed("Advisory")).mockResolvedValueOnce(feed("Warning", "43.9"));
    const zones = await fetchTsunamiZones(now);
    expect(zones).toHaveLength(1);
    expect(zones[0]).toMatchObject({ hazardKind: "tsunami", radiusKm: 1000, modes: ["sea"], activeUntil: "2026-12-19T13:05:56.000Z" });
    expect(zones[0].label).toBe("Tsunami warning, M7.2 earthquake — near the Kuril Islands");
  });

  it("treats a page that is not the feed as an outage", async () => {
    fetchText.mockResolvedValue("<html></html>");
    await expect(fetchTsunamiZones(now)).rejects.toThrow("Invalid tsunami");
  });
});

describe("whether a base is still a base", () => {
  const check = (extract, ...categories) => notABase({ extract, categories });

  it("keeps working bases, whatever categories their past left behind", () => {
    expect(check("RAF Lakenheath (IATA: LKZ) is a Royal Air Force station near Lakenheath.", "Military airbases established in 1941")).toBeNull();
    expect(check("HMNB Devonport is the largest naval base in Western Europe.", "Industrial archaeological sites in Devon")).toBeNull();
  });

  it("drops closed ones", () => {
    expect(check("Camp Enari (also known as Dragon Mountain) is a former U.S. Army base.", "Military installations closed in 1972")).toContain("category");
    expect(check("Aiken Air Force Station is a closed United States Air Force radar station.")).toBe("described as closed");
    expect(check("Harwich Dockyard was a Royal Navy dockyard.")).toBe("described in the past tense");
  });

  it("drops civil airfields on old military ground", () => {
    expect(check("Denham Aerodrome is an operational general aviation aerodrome.", "Airports in England", "Royal Air Force stations of World War II in the United Kingdom")).toBe("not described as military");
  });
});
