import { useMemo, useState } from "react";
import { cyberIcon, type useCyberReports } from "../map/cyber";
import feedStatusData from "../data/feedStatus.json";
import cyberSources from "../data/cyberSources.json";
import cyberStatus from "../data/cyberStatus.json";
import cyberCountries from "../data/cyberCountries.json";
import { CABLE_COLOR, HAZARD_KIND_COLORS, KIND_COLORS } from "../map/modeStyle";
import { hazardZones } from "../engine/zones";
import { failingSourcesFor, type FeedStatusData } from "../engine/feedFreshness";
import type { NodeKind } from "../engine/types";

const feedStatus = feedStatusData as FeedStatusData;
const regions = new Intl.DisplayNames(["en"], { type: "region" });
const countryNames: Record<string, string> = cyberCountries.names;
const countryOptions = cyberCountries.codes.map((code) => ({
  code, name: countryNames[code] ?? regions.of(code) ?? code,
})).sort((a, b) => a.name.localeCompare(b.name, "en"));

function CyberSources() {
  const [country, setCountry] = useState(countryOptions[0].name);
  const volumes: Record<string, number | null> = cyberStatus.feeds;
  const checked = new Date(cyberStatus.checkedAt);
  const stale = Date.now() - checked.getTime() > 12 * 3600000;
  return (
    <details className="cyber-sources">
      <summary>Cyber news sources</summary>
      <div className="cyber-coverage">
        <strong>{stale ? "Stale" : "Last scan"} · {checked.toLocaleString()}</strong>
        {cyberStatus.countrySearches}/{cyberStatus.scheduled} country searches responded.<br />
        Last 7 days in this scan: {cyberStatus.recentMapped} articles mapped, {cyberStatus.recentUnlocated} possible reports without a location.
        <p>Counts below are recent articles before filtering, not confirmed attacks.</p>
      </div>
      <label>
        Country searches
        <select value={country} onChange={(event) => setCountry(event.target.value)}>
          {countryOptions.map(({ code, name }) => <option key={code} value={name}>{name}</option>)}
        </select>
      </label>
      {Object.entries(cyberCountries.sectors).map(([sector, feeds]) => (
        <div key={sector}>
          <strong>{sector}</strong>
          {Object.entries(feeds).map(([name, prefix]) => (
            <a key={name} href={prefix + encodeURIComponent(country)} target="_blank" rel="noreferrer">{name}</a>
          ))}
        </div>
      ))}
      <div className="map-legend-divider" />
      {Object.entries(cyberSources).map(([region, feeds]) => (
        <div key={region}>
          <strong>{region}</strong>
          {Object.entries(feeds).map(([name, url]) => (
            <a key={name} href={url} target="_blank" rel="noreferrer">{name} · {volumes[name] ?? "Unavailable"}</a>
          ))}
        </div>
      ))}
      <a href="https://www.gdeltproject.org/" target="_blank" rel="noreferrer">GDELT news search · {volumes.GDELT ?? "Unavailable"}</a>
    </details>
  );
}

const KIND_LABELS: Record<NodeKind, string> = {
  capital: "Capital",
  city: "Major City",
  seaport: "Seaport",
  airport: "Airport",
  railhub: "Rail Hub",
  military: "Military (restricted)",
};

const ORDER: NodeKind[] = ["capital", "city", "seaport", "airport", "railhub", "military"];

const ROLE_ROWS: { label: string; color: string }[] = [
  { label: "Origin", color: "#4ade80" },
  { label: "Destination", color: "#f87171" },
  { label: "Via point", color: "#a78bfa" },
];

const HAZARD_ROWS: { kind: string; label: string; effect: string }[] = [
  { kind: "earthquake", label: "Earthquake", effect: "no civilian transit" },
  { kind: "tsunami", label: "Tsunami", effect: "sea legs avoid" },
  { kind: "volcano", label: "Eruption", effect: "no civilian transit" },
  { kind: "ash", label: "Volcanic ash", effect: "flights avoid" },
  { kind: "cyclone", label: "Tropical cyclone", effect: "sea legs avoid" },
  { kind: "navwarning", label: "Nav warning", effect: "sea legs avoid" },
  { kind: "shipattack", label: "Ship attack", effect: "sea legs avoid" },
  { kind: "gnss", label: "GPS jamming", effect: "sea legs caution" },
  { kind: "conflict", label: "Armed conflict", effect: "all legs avoid" },
  { kind: "flood", label: "Flooding", effect: "road/rail legs avoid" },
  { kind: "weather", label: "Severe weather", effect: "legs avoid" },
  { kind: "wildfire", label: "Wildfire", effect: "legs avoid" },
];

interface MapLegendProps {
  cyber: ReturnType<typeof useCyberReports>;
  /** Military installations start hidden for civilian cargo; their legend dot is the switch. */
  showMilitary: boolean;
  onToggleMilitary: () => void;
  /** Hazard kinds currently off the map; each hazard row's dot switches its kind. */
  hiddenHazardKinds: string[];
  onToggleHazardKind: (kind: string) => void;
  showCables: boolean;
  onToggleCables: () => void;
}

/** A legend colour dot that doubles as a show/hide switch: filled when shown, a hollow ring when hidden. */
function DotSwitch({ color, on, label, onToggle }: { color: string; on: boolean; label: string; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={`map-legend-dot map-legend-dot-switch ${on ? "" : "map-legend-dot-off"}`}
      style={on ? { background: color, borderColor: color } : { borderColor: color }}
      aria-pressed={on}
      aria-label={`${on ? "Hide" : "Show"} ${label} on the map`}
      title={`${on ? "Hide" : "Show"} ${label} on the map`}
      onClick={onToggle}
    />
  );
}

export function MapLegend({ cyber, showMilitary, onToggleMilitary, hiddenHazardKinds, onToggleHazardKind, showCables, onToggleCables }: MapLegendProps) {
  const [open, setOpen] = useState(() => !window.matchMedia("(max-width: 760px)").matches);
  // A hazard kind with nothing live right now is still worth listing, so the map reading "all wildfire" is visibly the feed's doing rather than a missing layer.
  const hazardCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const zone of hazardZones) counts[zone.hazardKind ?? ""] = (counts[zone.hazardKind ?? ""] ?? 0) + 1;
    return counts;
  }, []);

  return (
    <div className="map-legend">
      <button
        type="button"
        className="map-legend-toggle"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
      >
        <span className="map-legend-caret" aria-hidden="true">
          {open ? "▾" : "▸"}
        </span>
        Legend
      </button>
      {open && (
        <div className="map-legend-body">
          {ORDER.map((kind) => (
            <div key={kind} className={`map-legend-row ${kind === "military" && !showMilitary ? "map-legend-row-hidden" : ""}`}>
              {kind === "military" ? (
                <DotSwitch color={KIND_COLORS[kind]} on={showMilitary} label="military installations" onToggle={onToggleMilitary} />
              ) : (
                <span className="map-legend-dot" style={{ background: KIND_COLORS[kind] }} />
              )}
              {KIND_LABELS[kind]}
            </div>
          ))}
          <div className="map-legend-divider" />
          {ROLE_ROWS.map((r) => (
            <div key={r.label} className="map-legend-row">
              <span className="map-legend-dot" style={{ background: r.color }} />
              {r.label}
            </div>
          ))}
          <div className="map-legend-divider" />
          <div className={`map-legend-row ${showCables ? "" : "map-legend-row-hidden"}`}>
            <DotSwitch color={CABLE_COLOR} on={showCables} label="undersea cables" onToggle={onToggleCables} />
            Undersea cables
          </div>
          <div className="map-legend-row" title="News reports, not verified incidents. Click a triangle for dates, location basis and sources.">
            <button
              type="button"
              className="cyber-switch"
              aria-pressed={cyber.visible}
              aria-label={`${cyber.visible ? "Hide" : "Show"} cyber reports on the map`}
              onClick={() => cyber.setVisible(!cyber.visible)}
            >
              <svg viewBox="0 0 32 32" width="20" height="20" aria-hidden="true">
                {cyberIcon.map(({ fill, path }) => <path key={path} fill={fill} d={path} />)}
              </svg>
            </button>
            Cyber incidents {cyber.visible && `(${cyber.status})`}
            <select aria-label="Cyber report period" value={cyber.days} onChange={(e) => {
              cyber.setDays(Number(e.target.value));
              cyber.setVisible(true);
            }}>
              <option value={7}>7 days</option>
              <option value={30}>30 days</option>
              <option value={365}>1 year</option>
              <option value={0}>All</option>
            </select>
          </div>
          <CyberSources />
          <div className="map-legend-divider" />
          <div className="map-legend-heading">Active hazards</div>
          {HAZARD_ROWS.map((r) => {
            const count = hazardCounts[r.kind] ?? 0;
            // A zero is only "none right now" if every feed behind it answered.
            // Otherwise it is unknown, and says so instead of looking like calm.
            // Any other count with a failing feed is real but may be incomplete.
            const failing = failingSourcesFor(r.kind, feedStatus, Date.now());
            const failed = count === 0 && failing.length > 0;
            const incomplete = count > 0 && failing.length > 0;
            const title = failing.length > 0
              ? `${r.label} — ${failed ? "no data" : "may be incomplete"}: ${failing.map((f) => `${f.label}: ${f.reason}`).join("; ")}`
              : `${r.label} — ${r.effect}`;
            const shown = !hiddenHazardKinds.includes(r.kind);
            return (
              <div
                key={r.kind}
                className={[
                  "map-legend-row",
                  failed ? "map-legend-row-failed" : count === 0 ? "map-legend-row-empty" : "",
                  shown ? "" : "map-legend-row-hidden",
                ].join(" ")}
                title={title}
              >
                <DotSwitch
                  color={HAZARD_KIND_COLORS[r.kind]}
                  on={shown}
                  label={r.label.toLowerCase()}
                  onToggle={() => onToggleHazardKind(r.kind)}
                />
                <span className="map-legend-label">{r.label}</span>
                <span className="map-legend-effect">{r.effect}</span>
                {failed ? (
                  <span className="map-legend-count map-legend-count-failed">FAIL</span>
                ) : (
                  <span className={`map-legend-count ${incomplete ? "map-legend-count-failed" : ""}`}>{incomplete ? "⚠ " : ""}{count}</span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
