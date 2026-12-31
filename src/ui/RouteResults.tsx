import { useState } from "react";
import type { PriceParts, RouteOption } from "../engine/types";
import { SECURITY_ALERT_THRESHOLD } from "../engine/indices";
import { breakEvenCargoValue } from "../engine/cargoValue";
import { corridorFor } from "../engine/corridors";
import { gaugeLabel } from "../engine/railGauge";
import { MODE_COLORS, MODE_LABELS } from "../map/modeStyle";
import { roundedLegPrices } from "./legRounding";
import { useFormat } from "./settings";
import { routeCoverage } from "../engine/coverage";
import type { FeedStatusData } from "../engine/feedFreshness";

interface RouteResultsProps {
  feeds: FeedStatusData;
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

/** Whether paying for the fastest route makes sense, which turns on what the cargo is worth. */
function CargoValueBreakEven({ options }: { options: RouteOption[] }) {
  const format = useFormat();
  const [ratePercent, setRatePercent] = useState(18);
  const cheapest = options.find((o) => o.key === "cheapest");
  const fastest = options.find((o) => o.key === "fastest");
  if (!cheapest || !fastest) return null;
  const extra = fastest.totalEur - cheapest.totalEur;
  const days = (cheapest.totalHours - fastest.totalHours) / 24;
  if (!(extra > 0 && days > 0)) return null;
  const value = breakEvenCargoValue(extra, days, ratePercent / 100);
  const money = (eur: number) => format.price(format.toCurrency(eur));
  return (
    <label className="cargo-value">
      Fastest costs {money(extra)} more and saves {days.toFixed(1)} days. With a yearly holding cost of{" "}
      <input type="number" min={1} max={100} value={ratePercent} onChange={(e) => setRatePercent(Number(e.target.value))} /> % it pays off
      {value === null ? " at no cargo value." : ` when the cargo is worth more than ${money(value)}.`}
    </label>
  );
}

/** What the headline price covers. Rounded together, so the parts add up to it. */
function PriceBreakdown({ route }: { route: RouteOption }) {
  const format = useFormat();
  const sum = (part: keyof PriceParts) => format.toCurrency(route.legs.reduce((total, leg) => total + leg.parts[part], 0));
  const labels = ["freight", "handling", "tolls", "surcharges"] as const;
  const prices = roundedLegPrices(labels.map(sum));
  const containers = Number(route.units.toFixed(2));
  return (
    <div className="route-card-price-parts">
      {labels.map((label, i) => (prices[i] > 0 ? `${label} ${format.price(prices[i])}` : null)).filter(Boolean).join(" + ")}
      {` · model estimate for ${containers} container${containers === 1 ? "" : "s"}, not a quote. Customs, duty, cargo insurance and local delivery are not included.`}
    </div>
  );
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
  feeds,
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
          <PriceBreakdown route={opt} />
          <div className="route-card-uncertain">Monitoring · {routeCoverage(opt, feeds, Date.now())}. Not clearance.</div>
          {opt.checks.map((check) => (
            <div key={check} className="route-card-uncertain">⚠ {check}</div>
          ))}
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
      <CargoValueBreakEven options={options} />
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
