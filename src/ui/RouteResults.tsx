import { useState } from "react";
import type { RouteOption } from "../engine/types";
import { SECURITY_ALERT_THRESHOLD } from "../engine/indices";
import { corridorFor } from "../engine/corridors";
import { gaugeLabel } from "../engine/railGauge";
import { MODE_COLORS, MODE_LABELS } from "../map/modeStyle";
import { roundedLegPrices } from "./legRounding";
import { useFormat } from "./settings";

interface RouteResultsProps {
  options: RouteOption[];
  /** Display name for a node id, for the per-leg breakdown. */
  nodeName: (id: string) => string;
  selectedKey: string | null;
  onSelect: (key: string) => void;
  noRouteReason: string | null;
  saferAvailable: boolean;
  safetyRequested: boolean;
  onRequestSafer: () => void;
}

function formatHours(hours: number): string {
  const days = hours / 24;
  if (days >= 1) return `${days.toFixed(1)} d`;
  return `${Math.round(hours)} h`;
}

function formatLegHours(hours: number): string {
  if (hours >= 48) return `${(hours / 24).toFixed(1)} d`;
  return `${hours < 10 ? hours.toFixed(1) : Math.round(hours)} h`;
}

function securityTone(score: number): string {
  if (score < SECURITY_ALERT_THRESHOLD) return "bad";
  if (score < 60) return "warn";
  return "good";
}

/** The monitored chokepoints a route passes through, with their current status. */
function RouteCorridors({ route }: { route: RouteOption }) {
  const ids = new Set(route.legs.flatMap((leg) => Object.keys(leg.zones ?? {})));
  // A strait running normally with no threat is left out: a long voyage crosses a dozen.
  const crossed = [...ids]
    .map(corridorFor)
    .filter((c) => c !== undefined)
    .filter((c) => c.status !== "normal" || c.warRisk !== "low");
  if (crossed.length === 0) return null;
  return (
    <div className="route-corridors">
      {crossed.map((c) => (
        <span key={c.zoneId} className={`corridor-status corridor-${c.status}`}>
          {c.name}: {c.status} {c.disruption}/100, war risk {c.warRisk}
        </span>
      ))}
    </div>
  );
}

function LegDetail({ opt, index, nodeName }: { opt: RouteOption; index: number; nodeName: (id: string) => string }) {
  const format = useFormat();
  const leg = opt.legs[index];
  // Converted before rounding, so the legs still add up to the total in the currency shown.
  const prices = roundedLegPrices(opt.legs.map((l) => format.toCurrency(l.eur)));
  const runningPrice = prices.slice(0, index + 1).reduce((sum, v) => sum + v, 0);
  const runningHours = opt.legs.slice(0, index + 1).reduce((sum, l) => sum + l.hours, 0);
  const last = index === opt.legs.length - 1;
  return (
    <div className="leg-detail">
      <div className="leg-detail-title">
        <span className="leg-dot" style={{ background: MODE_COLORS[leg.mode] }} />
        Leg {index + 1}/{opt.legs.length}: {nodeName(leg.from)} → {nodeName(leg.to)}
      </div>
      <div className="leg-detail-figures">
        <span>{MODE_LABELS[leg.mode]}</span>
        <span>{format.distance(leg.distanceKm)}</span>
        <span>{formatLegHours(leg.hours)}</span>
        <span className="leg-detail-price">{format.price(prices[index])}</span>
      </div>
      <div className="leg-detail-running">
        {last ? "Route total" : "Running total"}: {format.price(runningPrice)} · {formatHours(runningHours)}
        {leg.breakOfGauge && ` · gauge change ${format.text(gaugeLabel(leg.breakOfGauge))}`}
        {leg.borderDelay && ` · ${leg.borderDelay}`}
      </div>
    </div>
  );
}

export function RouteResults({
  options,
  nodeName,
  selectedKey,
  onSelect,
  noRouteReason,
  saferAvailable,
  safetyRequested,
  onRequestSafer,
}: RouteResultsProps) {
  const format = useFormat();
  const [hovered, setHovered] = useState<{ key: string; index: number } | null>(null);
  if (options.length === 0) {
    return (
      <p className="hint">
        {noRouteReason ?? "No route found for the current constraints. Try allowing more transport modes."}
      </p>
    );
  }

  const bestSecurity = Math.max(...options.map((o) => o.securityScore));
  const atRisk = bestSecurity < SECURITY_ALERT_THRESHOLD;

  return (
    <div className="route-results">
      {options.map((opt) => (
        <button
          key={opt.key}
          className={`route-card ${opt.key === selectedKey ? "selected" : ""}`}
          aria-pressed={opt.key === selectedKey}
          onClick={() => onSelect(opt.key)}
        >
          <div className="route-card-header">
            <span className="route-card-title">{opt.label}</span>
            <span className="route-card-price">{format.price(format.toCurrency(opt.totalEur))}</span>
          </div>
          <div className="route-card-meta">
            <span>{formatHours(opt.totalHours)}</span>
            <span>·</span>
            <span>{opt.legs.length} leg{opt.legs.length === 1 ? "" : "s"}</span>
            <span>·</span>
            <span>{opt.transferCount} transfer{opt.transferCount === 1 ? "" : "s"}</span>
            <span>·</span>
            <span className={`route-security ${securityTone(opt.securityScore)}`}>
              security {opt.securityScore}
            </span>
          </div>
          <div className="route-card-legs" onMouseLeave={() => setHovered(null)}>
            {opt.legs.map((leg, i) => {
              const active = hovered?.key === opt.key && hovered.index === i;
              return (
                <span
                  key={i}
                  className={`leg-chip ${active ? "leg-chip-active" : ""}`}
                  style={{ borderColor: MODE_COLORS[leg.mode] }}
                  onMouseEnter={() => setHovered({ key: opt.key, index: i })}
                >
                  <span className="leg-dot" style={{ background: MODE_COLORS[leg.mode] }} />
                  {leg.mode}
                </span>
              );
            })}
          </div>
          {hovered?.key === opt.key && hovered.index < opt.legs.length && (
            <LegDetail opt={opt} index={hovered.index} nodeName={nodeName} />
          )}
          <RouteCorridors route={opt} />
          {opt.zoneLabels.length > 0 && (
            <div className="route-card-zones">crosses {opt.zoneLabels.map(format.text).join(" · ")}</div>
          )}
          {opt.transshipments.length > 0 && (
            <div className="route-card-transship">
              break of gauge — transship at {format.text(opt.transshipments.join(" · "))}
            </div>
          )}
          {opt.borderDelays.length > 0 && (
            <div className="route-card-transship">{opt.borderDelays.join(" · ")}</div>
          )}
          {opt.conditions.length > 0 && (
            <div className="route-card-transship">{format.text(opt.conditions.join(" · "))}</div>
          )}
          {opt.hazardWarnings.length > 0 && (
            <div className="route-card-hazard">⚠ possible exposure during transit: {opt.hazardWarnings.map(format.text).join(" · ")}</div>
          )}
          {opt.uncertainHazards.length > 0 && (
            <div className="route-card-uncertain">
              conditions uncertain at arrival: {opt.uncertainHazards.map(format.text).join(" · ")}
            </div>
          )}
          {opt.upcomingHazards.length > 0 && (
            <div className="route-card-cleared">
              forecast begins after passage: {opt.upcomingHazards.map(format.text).join(" · ")}
            </div>
          )}
          {opt.clearedHazards.length > 0 && (
            <div className="route-card-cleared">
              forecast ends before arrival: {opt.clearedHazards.map(format.text).join(" · ")}
            </div>
          )}
          {opt.uncertainHazards.length + opt.upcomingHazards.length + opt.clearedHazards.length > 0 && (
            <div className="route-card-hazard-note">price and security still count these, to be cautious</div>
          )}
        </button>
      ))}
      {atRisk && saferAvailable && !safetyRequested && (
        <button className="route-safety-cta" onClick={onRequestSafer}>
          Security below {SECURITY_ALERT_THRESHOLD} — show a safer routing
        </button>
      )}
      {atRisk && !saferAvailable && (
        <p className="hint">
          Security below {SECURITY_ALERT_THRESHOLD}: the risk is at a stop you picked, so no rerouting can avoid it.
        </p>
      )}
    </div>
  );
}
