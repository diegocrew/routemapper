export interface FeedSourceStatus {
  id: string;
  label: string;
  /** "partial": the feed answered, but some of its items could not be read, so its count may be too low. */
  status: "ok" | "partial" | "stale" | "unavailable";
  lastSuccessAt: string | null;
  expiresAt: string | null;
  retainedZones: number;
  received?: number;
  mapped?: number;
  advisories?: { id: string; area: string; label: string; issued: string }[];
  /** Why the last fetch failed; present only when it did. */
  error?: string;
}

/** A hand-curated file compared against an authoritative list (e.g. EASA bulletins vs airspace.json). */
export interface FeedCheck {
  id: string;
  label: string;
  status: "ok" | "drift" | "unavailable";
  checkedAt: string;
  detail: string;
}

export interface FeedStatusData {
  updatedAt: string | null;
  sources: FeedSourceStatus[];
  checks?: FeedCheck[];
}

/**
 * Which feeds a hazard kind's count depends on. Conflict is absent on purpose:
 * its pipeline keeps the committed file rather than ever publishing an empty
 * one, so a zero there cannot come from a dead feed.
 */
export const HAZARD_KIND_SOURCES: Record<string, string[]> = {
  earthquake: ["usgs", "emsc"],
  volcano: ["gdacs"],
  ash: ["awc"],
  // NHC and JTWC cover every ocean between them, so a GDACS outage alone leaves the count good.
  cyclone: ["nhc", "jtwc"],
  tsunami: ["tsunami"],
  navwarning: ["nga", "ukho", "shom", "ihm", "ccg", "kyst", "brest", "toulon", "cherbourg", "martinique", "cayenne"],
  flood: ["gdacs", "nws", "wmo"],
  weather: ["nws", "wmo"],
  gnss: ["gpsjam"],
  shipattack: ["ukmto"],
  wildfire: ["firms", "gdacs"],
};

export interface FailingSource {
  id: string;
  label: string;
  reason: string;
}

/**
 * The feeds behind a hazard kind that cannot currently vouch for its count.
 * A zero from a kind with any failing feed is "we don't know", not "none":
 * FIRMS once reported zero fires for a month because its satellite had been
 * retired. A feed missing from the status file entirely counts as failing too.
 */
export function failingSourcesFor(kind: string, data: FeedStatusData, now: number): FailingSource[] {
  const failing: FailingSource[] = [];
  for (const id of HAZARD_KIND_SOURCES[kind] ?? []) {
    const source = data.sources.find((s) => s.id === id);
    if (!source) {
      failing.push({ id, label: id, reason: "no status recorded" });
      continue;
    }
    const freshness = sourceFreshness(source, now);
    if (freshness === "current") continue;
    failing.push({ id, label: source.label, reason: source.error ?? freshness });
  }
  return failing;
}

export function sourceFreshness(source: FeedSourceStatus, now: number): "current" | "partial" | "stale" | "unavailable" {
  if (source.status === "unavailable") return "unavailable";
  const expiry = Date.parse(source.expiresAt ?? "");
  if (!Number.isFinite(expiry) || expiry <= now) return "unavailable";
  if (source.status === "partial") return "partial";
  return source.status === "ok" ? "current" : "stale";
}