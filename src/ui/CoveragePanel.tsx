import { useMemo, useState } from "react";
import { approaches, areaCoverage, aviationCoverage, feedCoverage, regions, type Coverage } from "../engine/coverage";
import { corridors, landCorridors } from "../engine/corridors";
import { HAZARD_KIND_SOURCES, sourceFreshness } from "../engine/feedFreshness";
import type { Network } from "../engine/incidents";
import type { useMonitor } from "./useMonitor";

const DAY = 86400000;
const label = (value: Coverage) => <strong className={`coverage-${value}`}>{value}</strong>;

export function CoveragePanel({ data, nodes }: { data: ReturnType<typeof useMonitor>; nodes: Network }) {
  const { feeds, now, ports, signals } = data;
  const countries = useMemo(() => [...new Set([...nodes.values()].filter((n) => n.kind !== "military").map((n) => n.country))].sort(), [nodes]);
  const [country, select] = useState("Netherlands");
  const hubs = [...nodes.values()].filter((n) => n.country === country && n.kind === "seaport");
  const portsFresh = ports.asOf && now - Date.parse(ports.asOf) < 21 * DAY;
  const regional = regions.map((r) => ({ ...r, status: areaCoverage(r, feeds, now) }));
  const primary = regional.filter((r) => r.status === "current").length;
  const feed = (id: string) => {
    const source = feeds.sources.find((s) => s.id === id);
    return source ? `${source.label}: ${sourceFreshness(source, now)}` : `${id}: missing`;
  };
  const conflicts = data.live.filter((e) => e.status === "conflicting");
  const signalStatus = (names: string[]): Coverage => {
    if (!names.length) return "unmonitored";
    return signals?.sources.some((s) => names.includes(s.name) && !s.failed && s.lastSuccess && now - Date.parse(s.lastSuccess) < 12 * 3600000)
      ? "partial" : "unavailable";
  };
  const rail = country === "Netherlands" ? ["ProRail", "FNV Rail"] : country === "United Kingdom" ? ["Network Rail"] : [];
  const border = ["Canada", "Mexico", "United States"].includes(country);
  return <details>
    <summary>Intelligence coverage · {primary}/{regions.length} NAVAREAs current</summary>
    <div className="monitor-body">
      <small>Feed health, not permission to travel. A coastal feed cannot cover a whole ocean region. Current means the list was checked, not that every warning was mapped.</small>
      {conflicts.map((e) => <p key={e.id}>{label("conflicting")} · {e.label} · excluded until resolved</p>)}
      <details>
        <summary>Navigational warnings by region</summary>
        <a href="https://iho.int/navigation-warnings-on-the-web" target="_blank" rel="noreferrer">IHO coordinator directory</a>
        {regional.map((r) => <p key={r.area}>NAVAREA {r.area} · {r.coordinator} · {label(r.status)}
          <br /><small>{r.primary ? feed(r.primary) : "No coordinator feed"}{r.coastal?.map((id) => ` · ${feed(id)}`)}</small>
        </p>)}
      </details>
      <label>Country coverage
        <select value={country} onChange={(e) => select(e.target.value)}>
          {countries.map((name) => <option key={name}>{name}</option>)}
        </select>
      </label>
      <small>Direct observations for modelled hubs, not nationwide coverage.</small>
      {hubs.length === 0 && <p>Port calls: {label("unmonitored")}</p>}
      {hubs.map((hub) => <p key={hub.id}>{hub.name} · port calls: {label(!ports.ports.some((p) => p.nodeId === hub.id)
        ? "unmonitored" : portsFresh ? "partial" : "unavailable")} {ports.asOf && `· dataset ${ports.asOf}`}</p>)}
      <p>Rail notices: {label(signalStatus(rail))} {rail.join(", ")}</p>
      <p>Truck waits: {label(signalStatus(border ? ["CBP commercial lanes"] : []))} {border && "US-bound commercial crossings only"}</p>
      <p>Air · EASA list: {label(aviationCoverage(feeds, now))} · not live NOTAMs</p>
      <p>Weather: {label(feedCoverage(country === "United States" ? ["wmo", "nws"] : ["wmo"], feeds, now) === "unavailable"
        ? "unavailable" : "partial")} · global alerts only; local completeness unknown</p>
      <details>
        <summary>Corridor coverage · {corridors.length} sea, {landCorridors.length} land</summary>
        {corridors.map((c) => <p key={c.zoneId}>{c.name} · traffic to {c.asOf} {now - Date.parse(c.asOf) > 21 * DAY && label("unavailable")}
          {(approaches[c.zoneId] ?? []).map((area) => <span key={area}> · {area} {label(regional.find((r) => r.area === area)!.status)}</span>)}
        </p>)}
        {landCorridors.map((c) => <p key={c.zoneId}>{c.name} · direct traffic {label("unmonitored")}</p>)}
      </details>
      <details>
        <summary>Hazard source redundancy</summary>
        {Object.entries(HAZARD_KIND_SOURCES).map(([kind, ids]) => <p key={kind}>{kind}: {label(feedCoverage(ids, feeds, now))}
          <br /><small>{ids.map(feed).join(" · ")}{ids.length === 1 && " · single source"}</small>
        </p>)}
      </details>
    </div>
  </details>;
}
