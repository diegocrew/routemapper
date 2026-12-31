import type { Avoidance } from "./types";

export interface Warning extends Avoidance {
  id: string;
  kind: string;
  label: string;
  at: string;
  until: string;
  firstSeen: string;
  evidence: { source: string; url: string; at: string; collectedAt: string; datasetUpdatedAt?: string; detail: string }[];
  alternative: string;
  next: string;
}

export interface Episode {
  id: string;
  label: string;
  firstSeen: string;
  endedAt?: string;
}
export interface Signals {
  collectedAt: string;
  observations: number;
  corrections: number;
  warnings: Warning[];
  sources: { name: string; checkedAt: string; lastSuccess: string | null; failed?: boolean }[];
  episodes: Episode[];
  pilot: { key: string; name: string; weeks: {
    asOf: string; recent: number; weekday: number; seasonal: number; collectedAt: string; datasetUpdatedAt?: string;
  }[] }[];
}

export function readSignals(value: unknown): Signals {
  const data = value as Signals;
  if (!data || !Number.isFinite(Date.parse(data.collectedAt)) ||
    !Array.isArray(data.sources) || !data.sources.every((s) => typeof s?.name === "string" && Number.isFinite(Date.parse(s.checkedAt))) ||
    !Array.isArray(data.episodes) || !data.episodes.every((e) => typeof e?.id === "string" && typeof e.label === "string" && Number.isFinite(Date.parse(e.firstSeen))) ||
    !Array.isArray(data.pilot) || !data.pilot.every((p) => typeof p?.name === "string" && Array.isArray(p.weeks)
      && p.weeks.every((w) => w && [w.weekday, w.seasonal, w.recent].every(Number.isFinite))) ||
    !Array.isArray(data.warnings) || !data.warnings.every((w) => w && [w.id, w.key, w.kind, w.label, w.alternative, w.next].every((v) => typeof v === "string")
      && ["zone", "node", "border"].includes(w.target) && ["truck", "rail", "sea"].includes(w.mode)
      && [w.at, w.until, w.firstSeen].every((d) => Number.isFinite(Date.parse(d)))
      && Array.isArray(w.evidence) && w.evidence.length && w.evidence.every((e) => e && typeof e.source === "string"
        && typeof e.detail === "string" && new URL(e.url).protocol === "https:"))) {
    throw new Error("Invalid early warning data");
  }
  return data;
}

export type Review = { outcome: "false alarm" } | { outcome: "confirmed"; confirmedAt: string };

export function scorecard(episodes: Episode[], reviews: Record<string, Review>) {
  let falseAlarms = 0;
  const leads: number[] = [];
  for (const episode of episodes) {
    const review = reviews[episode.id];
    if (review?.outcome === "false alarm") falseAlarms++;
    if (review?.outcome === "confirmed") leads.push((Date.parse(review.confirmedAt) - Date.parse(episode.firstSeen)) / 3600000);
  }
  return {
    falseAlarms, confirmed: leads.length, pending: episodes.length - falseAlarms - leads.length,
    meanLead: leads.length ? leads.reduce((sum, n) => sum + n, 0) / leads.length : null,
  };
}
