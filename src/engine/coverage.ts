import { sourceFreshness, type FeedStatusData } from "./feedFreshness";
import type { Notice } from "./incidents";
import type { BaseEdge } from "./types";

export type Coverage = "current" | "partial" | "unavailable" | "unmonitored" | "conflicting";
export interface Region {
  area: string;
  coordinator: string;
  primary?: string;
  coastal?: string[];
}

// Coastal series cover only part of an area. They can never stand in for its coordinator.
export const regions: Region[] = [
  { area: "I", coordinator: "United Kingdom", primary: "ukho", coastal: ["cherbourg"] },
  { area: "II", coordinator: "France", primary: "shom", coastal: ["brest"] },
  { area: "III", coordinator: "Spain", primary: "ihm", coastal: ["toulon"] },
  { area: "IV", coordinator: "United States", primary: "nga", coastal: ["martinique", "cayenne"] },
  { area: "V", coordinator: "Brazil" },
  { area: "VI", coordinator: "Argentina" },
  { area: "VII", coordinator: "South Africa" },
  { area: "VIII", coordinator: "India" },
  { area: "IX", coordinator: "Pakistan" },
  { area: "X", coordinator: "Australia" },
  { area: "XI", coordinator: "Japan" },
  { area: "XII", coordinator: "United States", primary: "nga" },
  { area: "XIII", coordinator: "Russian Federation" },
  { area: "XIV", coordinator: "New Zealand" },
  { area: "XV", coordinator: "Chile" },
  { area: "XVI", coordinator: "Peru" },
  { area: "XVII", coordinator: "Canada", primary: "ccg" },
  { area: "XVIII", coordinator: "Canada", primary: "ccg" },
  { area: "XIX", coordinator: "Norway", primary: "kyst" },
  { area: "XX", coordinator: "Russian Federation" },
  { area: "XXI", coordinator: "Russian Federation" },
];

/** Screening associations, not NAVAREA boundary polygons. Include both approaches at a boundary. */
export const approaches: Record<string, string[]> = {
  black_sea: ["III"], northern_sea_route: ["XX", "XXI"], persian_gulf_war_risk: ["IX"], arabian_sea_war_risk: ["IX"],
  gulf_of_guinea: ["II"], baltic_ice: ["I"], okhotsk_ice: ["XIII"],
  suez_canal: ["III", "IX"], panama_canal: ["IV", "XII"], bab_el_mandeb: ["IX"], hormuz: ["IX"],
  malacca: ["VIII", "XI"], turkish_straits: ["III"], taiwan_strait: ["XI"], gibraltar: ["II", "III"],
  dover_strait: ["I"], korea_strait: ["XI"], lombok_strait: ["XI"], cape_of_good_hope: ["VII"],
  azov_sea: ["III"], oresund: ["I"], magellan_strait: ["VI", "XV"], sunda_strait: ["XI"],
  makassar_strait: ["XI"], luzon_strait: ["XI"], balabac_strait: ["XI"], mindoro_strait: ["XI"],
  ombai_strait: ["XI", "X"], torres_strait: ["X"], bohai_strait: ["XI"], tsugaru_strait: ["XI"],
  bering_strait: ["XII", "XIII", "XVII"], windward_passage: ["IV"], mona_passage: ["IV"], yucatan_channel: ["IV"],
};

export function feedCoverage(ids: string[], feeds: FeedStatusData, now: number): Coverage {
  if (!ids.length) return "unmonitored";
  const states = ids.map((id) => {
    const source = feeds.sources.find((s) => s.id === id);
    return source && sourceFreshness(source, now);
  });
  if (states.every((s) => s === "current")) return "current";
  return states.some((s) => s === "current" || s === "partial") ? "partial" : "unavailable";
}

export function areaCoverage(region: Region, feeds: FeedStatusData, now: number): Coverage {
  const main = feedCoverage(region.primary ? [region.primary] : [], feeds, now);
  if (main === "current" || main === "partial") return main;
  const coast = feedCoverage(region.coastal ?? [], feeds, now);
  return coast === "current" || coast === "partial" ? "partial" : main;
}

export function aviationCoverage(feeds: FeedStatusData, now: number): Coverage {
  const check = feeds.checks?.find((c) => c.id === "czib");
  if (!check || check.status === "unavailable" || !(now - Date.parse(check.checkedAt) < 86400000)) return "unavailable";
  return check.status === "drift" ? "conflicting" : "partial";
}

/** Only compare independent, still-valid statements about the same action and scope. */
export function disputed(notices: Notice[], now: number) {
  const groups = new Map<string, Map<string, Notice>>();
  for (const n of notices) {
    if (Date.parse(n.effectiveAt) > now || Date.parse(n.verifiedAt) > now) continue;
    const id = JSON.stringify([n.id, n.target, n.key, n.mode]);
    const sources = groups.get(id) ?? new Map();
    const previous = sources.get(n.source);
    if (!previous || Date.parse(n.verifiedAt) > Date.parse(previous.verifiedAt)) sources.set(n.source, n);
    groups.set(id, sources);
  }
  return [...groups.values()].flatMap((sources) => {
    const valid = [...sources.values()].filter((n) => Date.parse(n.expiresAt) > now);
    return valid.some((n) => n.status === "closed") && valid.some((n) => n.status === "reopened") ? valid : [];
  });
}

export function routeCoverage(route: { legs: Pick<BaseEdge, "mode" | "zones">[] }, feeds: FeedStatusData, now: number) {
  const notes = new Set<string>();
  for (const leg of route.legs) {
    if (leg.mode === "sea") {
      const areas = Object.keys(leg.zones ?? {}).flatMap((id) => approaches[id] ?? []);
      if (!areas.length) notes.add("Sea beyond tracked chokepoints: coverage unknown");
      for (const area of areas) {
        const region = regions.find((r) => r.area === area)!;
        notes.add(`NAVAREA ${area}: ${areaCoverage(region, feeds, now)}`);
      }
    } else if (leg.mode === "air") {
      notes.add(`Airspace: ${aviationCoverage(feeds, now)} (advisories, not live NOTAMs)`);
    } else {
      notes.add(`${leg.mode === "rail" ? "Rail" : "Road"}: local access unverified`);
    }
  }
  return [...notes].join(" · ");
}
