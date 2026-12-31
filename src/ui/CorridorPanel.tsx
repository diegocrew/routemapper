import { useState } from "react";
import { corridors, landCorridors, type Corridor } from "../engine/corridors";
import type { Incident } from "../engine/incidents";

const WIDTH = 280;
const HEIGHT = 56;
const PAD = 5;
const DAY_MS = 86_400_000;

const STATUS_ICON = { normal: "●", strained: "▲", disrupted: "■" };

const formatDay = (ms: number) =>
  new Date(ms).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

/** Daily transits over the last 180 days, against the two-year median as a dashed line. */
function TransitChart({ corridor }: { corridor: Corridor }) {
  const { daily, baseline, asOf, name } = corridor;
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(baseline, ...daily, 1);
  const x = (i: number) => PAD + (i / Math.max(1, daily.length - 1)) * (WIDTH - 2 * PAD);
  const y = (v: number) => HEIGHT - PAD - (v / max) * (HEIGHT - 2 * PAD);
  const dayAt = (i: number) => Date.parse(asOf) - (daily.length - 1 - i) * DAY_MS;

  return (
    <figure className="transit-chart">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        role="img"
        aria-label={`${name}: ${corridor.recent} transits a day in the latest week, two-year median ${baseline}`}
        onPointerMove={(e) => {
          const box = e.currentTarget.getBoundingClientRect();
          const at = (((e.clientX - box.left) / box.width) * WIDTH - PAD) / (WIDTH - 2 * PAD);
          setHover(Math.min(daily.length - 1, Math.max(0, Math.round(at * (daily.length - 1)))));
        }}
        onPointerLeave={() => setHover(null)}
      >
        <line className="transit-chart-axis" x1={PAD} x2={WIDTH - PAD} y1={y(0)} y2={y(0)} />
        <line className="transit-chart-median" x1={PAD} x2={WIDTH - PAD} y1={y(baseline)} y2={y(baseline)} />
        <polyline className="transit-chart-line" points={daily.map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
        {hover !== null && (
          <>
            <line className="transit-chart-axis" x1={x(hover)} x2={x(hover)} y1={PAD} y2={HEIGHT - PAD} />
            <circle className="transit-chart-dot" cx={x(hover)} cy={y(daily[hover])} r={4} />
          </>
        )}
      </svg>
      <figcaption>
        {hover === null
          ? `${formatDay(dayAt(0))} – ${formatDay(dayAt(daily.length - 1))} · dashed: two-year median ${baseline}/day`
          : `${formatDay(dayAt(hover))}: ${daily[hover]} transits`}
      </figcaption>
    </figure>
  );
}

export function CorridorPanel({ notices }: { notices: Incident[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const affected = (id: string) => notices.filter((e) => e.rules.some((rule) => rule.target === "zone" && rule.key === id));
  const status = (id: string) => affected(id).filter((e) => e.status !== "reopened")
    .map((e) => `${e.modes.join("/")} ${e.status}`).join(", ");
  const disrupted = [...corridors, ...landCorridors].filter((c) =>
    c.status === "disrupted" || affected(c.zoneId).some((e) => e.status === "closed" || e.status === "disrupted")).length;

  return (
    <details className="info-section">
      <summary>
        Chokepoints: {corridors.length === 0 ? "no data" : disrupted > 0 ? `${disrupted} disrupted` : "none disrupted"}
      </summary>
      <div className="corridor-heading">Sea straits and canals</div>
      <ul>
        {corridors.map((c) => (
          <li key={c.zoneId}>
            <button
              type="button"
              className="corridor-row"
              aria-expanded={openId === c.zoneId}
              onClick={() => setOpenId((prev) => (prev === c.zoneId ? null : c.zoneId))}
            >
              <span>{c.name}</span>
              <span className={`corridor-status corridor-${status(c.zoneId) ? "disrupted" : c.status}`}>
                {status(c.zoneId) || `${STATUS_ICON[c.status]} ${c.status} ${c.disruption}`}
              </span>
            </button>
            {openId === c.zoneId && (
              <div className="corridor-detail">
                {affected(c.zoneId).map((e) => <p key={e.id}>{e.label} · {e.source} · {e.status}</p>)}
                <div>
                  {c.recent}/day now, {c.baseline}/day normally · war risk {c.warRisk}
                  {c.incidents > 0 && ` · ${c.incidents} incident area${c.incidents === 1 ? "" : "s"}`}
                </div>
                <TransitChart corridor={c} />
              </div>
            )}
          </li>
        ))}
      </ul>
      <div className="corridor-heading">Road and rail crossings</div>
      <ul>
        {landCorridors.map((c) => (
          <li key={c.zoneId} className="corridor-land">
            <span>{c.name}</span>
            <span className={`corridor-status corridor-${c.status}`}>
              {STATUS_ICON[c.status]} {c.closed ? "restricted" : status(c.zoneId) || `${c.status} ${c.disruption}`}
            </span>
          </li>
        ))}
      </ul>
      <p className="settings-note">Crossings have no public traffic counts: their score uses threat and live hazards only.</p>
    </details>
  );
}
