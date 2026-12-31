import { useEffect, useMemo, useRef, useState } from "react";
import { haversineKm } from "../engine/geo";
import { pairKey } from "../engine/graph";
import { exposed, nearby, type Incident, type Network, type Place } from "../engine/incidents";
import type { RouteEngine } from "../engine/pathfinder";
import type { Avoidance, RouteOption, RouteRequest } from "../engine/types";
import { getZone, hazardEdgeZones } from "../engine/zones";
import { getJson, type useMonitor } from "./useMonitor";
import { useWatches, type Watch } from "./useWatches";
import { useFormat } from "./settings";
import { restrictions } from "../engine/restrictions";
import { SignalEvidence, SignalPanel } from "./SignalPanel";
import { CoveragePanel } from "./CoveragePanel";

interface Props {
  data: ReturnType<typeof useMonitor>;
  nodes: Network;
  engine: RouteEngine;
  request: RouteRequest;
  route: RouteOption | null;
  operations: Incident[];
  place: Place | null;
  onPlace: (place: Place | null) => void;
  inspect: boolean;
  onInspect: (active: boolean) => void;
}

const normal = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
const date = (iso: string | number) => new Date(iso).toLocaleString();

function TownSearch({ onPlace }: Pick<Props, "onPlace">) {
  const [query, setQuery] = useState("");
  const [towns, setTowns] = useState<(Place & { search: string })[]>([]);
  const [error, setError] = useState("");
  const term = normal(query);
  const active = term.length >= 2;
  useEffect(() => {
    if (!active || towns.length) return;
    let current = true;
    setError("");
    getJson(`${import.meta.env.BASE_URL}towns.json`).then((data) => {
      if (!current) return;
      if (!Array.isArray(data)) throw new Error("Invalid town catalogue");
      setTowns(data.map(([name, lon, lat]: [string, number, number]) => ({ name, lon, lat, search: normal(name) })));
    }).catch((e) => { if (current) setError(String(e)); });
    return () => { current = false; };
  }, [active, towns.length]);
  const results = useMemo(() => {
    if (!active) return [];
    const found = towns.filter((town) => town.search.startsWith(term));
    return [...found.filter((t) => t.search.startsWith(`${term},`)), ...found.filter((t) => !t.search.startsWith(`${term},`))].slice(0, 8);
  }, [towns, active, term]);
  return <>
    <input aria-label="Find a town" placeholder="Find a town worldwide" value={query} onChange={(e) => setQuery(e.target.value)} />
    {active && !results.length && <p>{error || (towns.length ? "Not listed. Drop a pin instead." : "Loading GeoNames…")}</p>}
    {results.map(({ name, lon, lat }) => <button key={`${name}:${lon}:${lat}`} onClick={() => {
      onPlace({ name, lon, lat }); setQuery("");
    }}>{name}</button>)}
  </>;
}

function linkLabel(rule: Avoidance, nodes: Network) {
  if (rule.target === "node") return nodes.get(rule.key)?.name;
  if (rule.target === "zone") return getZone(rule.key)?.label;
  return rule.key.split("|").map((k) => nodes.get(k)?.name ?? k).join(" – ");
}

function Evidence({ event, nodes }: { event: Incident; nodes: Network }) {
  const links = event.hazard && !event.untagged ? Object.entries(hazardEdgeZones).filter(([, ids]) => Object.hasOwn(ids, event.id))
    .map(([key]) => {
      const [a, b, mode] = key.split("|");
      return `${nodes.get(a)?.name ?? a} – ${nodes.get(b)?.name ?? b} (${mode})`;
    }) : [];
  return <>
    {event.warning && <SignalEvidence warning={event.warning} />}
    {event.areaOnly && <p>Regional advisory only. The issuer provided no precise footprint. No automatic closure or surcharge.</p>}
    {event.updates?.map((update) => <p key={`${update.source}:${update.at}:${update.label}`}>
      {date(update.at)} · {update.source} · {update.label}
    </p>)}
    {event.history?.map((n) => <p key={`${n.source}:${n.verifiedAt}:${n.status}`}>
      {n.status} · {n.label} · <a href={n.url} target="_blank" rel="noreferrer">{n.source}</a><br />
      Effective {date(n.effectiveAt)} · verified {date(n.verifiedAt)} · verify again by {date(n.expiresAt)}
    </p>)}
    {event.hazard && <>
      <p>Exposure only, not a confirmed closure. {event.hazard.activeFrom && `From ${date(event.hazard.activeFrom)}. `}
        {event.hazard.activeUntil && `Report window ends ${date(event.hazard.activeUntil)}.`}</p>
      <p>{links.length ? `Modelled links exposed (${links.length}): ${links.slice(0, 6).join(", ")}` : "No matching tagged link. Local access unknown."}</p>
    </>}
    {event.status === "restricted" ? <p>Standing restriction, not a live report. Confirm with the operator before booking.</p>
      : !event.hazard && !event.warning && <p>{linkLabel(event.rules[0], nodes)} · {event.status === "unverified" ? "Last report expired. Verify access; reopening not inferred." : event.status}</p>}
  </>;
}

export function Monitor({ data, nodes, engine, request, route, operations, place, onPlace, inspect, onInspect }: Props) {
  const format = useFormat();
  const details = useRef<HTMLDetailsElement>(null);
  const [filter, setFilter] = useState("");
  const [scope, setScope] = useState("all");
  const [recent, setRecent] = useState(false);
  const [limit, setLimit] = useState(10);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [compare, setCompare] = useState(false);
  const inbox = useWatches(data.events, nodes, data.now, data.ready);
  const watch = (item: Watch) => {
    const { exists, toggle } = inbox.watchButton(item);
    return <button aria-pressed={exists} onClick={toggle}>{exists ? "Unwatch" : "Watch"} {item.name}</button>;
  };
  useEffect(() => {
    if (!place || !details.current) return;
    details.current.open = true;
    details.current.scrollIntoView({ block: "start" });
    details.current.querySelector(".monitor-body")?.scrollTo(0, 0);
    setExpanded(place.incidentId ?? null);
    setFilter("");
    setScope("all");
    setRecent(false);
    setLimit(10);
  }, [place]);
  const closest = useMemo(() => place ? [...nodes.values()].filter((n) => n.kind !== "military")
    .map((node) => ({ node, km: haversineKm(node, place) })).sort((a, b) => a.km - b.km).slice(0, 3) : [], [place, nodes]);
  const reports = useMemo(() => data.events.filter((e) =>
    (!recent || Date.parse(e.at) >= data.now - 86_400_000) &&
    (!place || nearby(e, place, 100)) && (scope === "all" || (scope === "operations" ? e.history : e.status === scope)) &&
    (!filter || normal(`${e.label} ${e.source} ${e.modes.join(" ")} ${e.hazard ? "" : linkLabel(e.rules[0], nodes)}`).includes(normal(filter))))
    .sort((a, b) => Number(b.id === place?.incidentId) - Number(a.id === place?.incidentId)),
  [place, data.events, data.now, recent, filter, scope, nodes]);
  const baseline = useMemo(() => request.avoid?.length && request.originId && request.destinationId
    ? engine.computeRoutes({ ...request, avoid: [] })[0] : null, [engine, request]);
  const blocked = operations.filter((e) => (e.status === "closed" || e.status === "conflicting") && baseline?.legs.some((leg) => exposed(e, leg, nodes)));
  const exposure = useMemo(() => {
    if (!route) return [];
    return [...operations, ...data.events.filter((e) => !e.history && e.status !== "restricted")].filter((e) =>
      e.status !== "reopened" && route.legs.some((leg) => exposed(e, leg, nodes)));
  }, [operations, data.events, route, nodes]);
  const alternative = useMemo(() => {
    if (!compare || !route || !exposure.length) return null;
    const avoid = [...request.avoid ?? []];
    for (const event of exposure) {
      if (!event.hazard) avoid.push(...event.rules);
      else for (const leg of route.legs) {
        if (exposed(event, leg, nodes)) avoid.push({ target: "leg", key: pairKey(leg.from, leg.to), mode: leg.mode });
      }
    }
    return engine.computeRoutes({ ...request, avoid }).find((r) =>
      !exposure.some((e) => r.legs.some((leg) => exposed(e, leg, nodes))));
  }, [compare, route, request, engine, exposure, nodes]);
  const delta = (a: RouteOption, b: RouteOption) => {
    const price = format.toCurrency(a.totalEur - b.totalEur);
    const hours = a.totalHours - b.totalHours;
    return `${price >= 0 ? "+" : "−"}${format.price(Math.abs(price))}, ${hours >= 0 ? "+" : ""}${hours.toFixed(1)} h`;
  };
  const errors = Object.entries(data.errors).filter(([, error]) => error);
  return <div className="monitor info-section">
    <CoveragePanel data={data} nodes={nodes} />
    {inbox.alerts.length > 0 && <strong role="status">{inbox.alerts.length} watchlist alerts · {inbox.alerts[0]}</strong>}
    {(!data.checked || data.errors.Operations) && <p className="monitor-warn">Closure feed {data.errors.Operations ? "unavailable; verify access" : "pending"}</p>}
    {blocked.length > 0 && <p className="monitor-warn">Excluded: {blocked.map((e) => e.label).join("; ")}.
      {route && baseline ? ` Selected vs blocked cheapest: ${delta(route, baseline)}.` : " No alternative found."}</p>}
    {route && exposure.length > 0 && <div className="monitor-impact">
      <b>Selected route · {exposure.length} reports</b>
      <small> Current exposure, not a forecast of access at arrival.</small>
      {exposure.slice(0, 3).map((e) => <p key={e.id}>{e.status}: {format.text(e.label)}</p>)}
      <details><summary>All affected links</summary>
        {exposure.map((e) => <p key={e.id}>{route.legs.filter((l) => exposed(e, l, nodes)).map((l) =>
          `${nodes.get(l.from)?.name} – ${nodes.get(l.to)?.name}`).join(", ")} · {e.status}: {format.text(e.label)}</p>)}
      </details>
      <button onClick={() => setCompare(!compare)}>{compare ? "Hide comparison" : "Compare bypass"}</button>
      {compare && (alternative ? <p>Modelled bypass: {alternative.legs.map((l) => `${nodes.get(l.from)?.name} (${l.mode})`).join(" → ")} → {nodes.get(alternative.legs.at(-1)!.to)?.name}
        <br />{delta(alternative, route)} vs selected. Verify local access.</p> : <p>No verified alternative in the model for these exposures.</p>)}
    </div>}
    <details ref={details}>
      <summary>What changed? · {data.live.filter((e) => e.status === "closed").length} closure notices · {inbox.watches.length} watches</summary>
      <div className="monitor-body">
        <small>Published notices checked: {data.checked ? date(data.checked) : "pending"}. Checks every 3 min while open. No report does not mean open. Standing rules are separate.</small>
        <button onClick={data.refresh}>Refresh reports</button>
        {errors.map(([name, message]) => <p className="monitor-warn" key={name}>{name}: {message}. Last available data shown.</p>)}
        {data.signals && <SignalPanel data={data.signals} now={data.now} show={() => {
          onPlace(null); setFilter(""); setScope("signal"); setRecent(false); setLimit(10);
        }} />}
        <TownSearch onPlace={onPlace} />
        <button aria-pressed={inspect} onClick={() => onInspect(!inspect)}>{inspect ? "Cancel pin" : "Drop pin on map"}</button>
        {place && <>
          <b>{place.name} · within {format.distance(100)}</b>
          {watch({ name: place.name, place })}
          <small>Nearest hubs by distance only. Local access unverified.</small>
          {closest[0] && <details><summary>Rules for nearest hub’s country: {closest[0].node.country}</summary>
            <p>Not a live status or a determination of which country the pin is in.</p>
            {restrictions.filter((r) => r.countries.includes(closest[0].node.country) || r.pairsWith?.includes(closest[0].node.country))
              .map((r) => <p key={r.id}>{r.modes.join(", ")} · {r.label}</p>)}
          </details>}
          {closest.map(({ node, km }) => <div key={node.id}>{node.kind} · {format.distance(km)} {watch({ name: node.name, node: node.id })}</div>)}
          <button onClick={() => onPlace(null)}>Back to world</button>
        </>}
        {route && watch({ name: `${nodes.get(route.legs[0].from)?.name} → ${nodes.get(route.legs.at(-1)!.to)?.name}`,
          legs: route.legs.map(({ from, to, mode, zones, via }) => ({ from, to, mode, via, zones:
            Object.fromEntries(Object.entries(zones ?? {}).filter(([id]) => !getZone(id)?.hazardKind)) })) })}
        {request.originId && watch({ name: nodes.get(request.originId)!.name, node: request.originId })}
        {request.destinationId && watch({ name: nodes.get(request.destinationId)!.name, node: request.destinationId })}
        <details>
          <summary>Watchlist & alerts ({inbox.alerts.length})</summary>
          <p>Saved in this browser. Alerts appear here while open or on your next visit.</p>
          {inbox.watches.map((item) => <div key={JSON.stringify(item.watch)}>{watch(item.watch)}</div>)}
          {inbox.alerts.length > 0 && <button onClick={inbox.clear}>Clear alerts</button>}
          {inbox.alerts.map((alert, i) => <p key={i}>{alert}</p>)}
        </details>
        {inbox.error && <p role="alert">{inbox.error}</p>}
        <input aria-label="Filter reports" placeholder="Search incident, mode or source" value={filter} onChange={(e) => { setFilter(e.target.value); setLimit(10); }} />
        <label><input type="checkbox" checked={recent} onChange={(e) => setRecent(e.target.checked)} /> Last 24 hours only</label>
        <select aria-label="Report status" value={scope} onChange={(e) => { setScope(e.target.value); setLimit(10); }}>
          {["all", "signal", "operations", "closed", "conflicting", "reopened", "disrupted", "reported", "forecast", "unverified", "restricted"].map((s) => <option key={s}>{s}</option>)}
        </select>
        <small>{reports.length} reports · newest first</small>
        {reports.slice(0, limit).map((e) => <article key={e.id}>
          <strong className={`event-${e.status}`}>{e.status} · {e.modes.join(", ")}</strong>
          <p>{format.text(e.label)}</p>
          <small>{e.source}{e.at && ` · ${date(e.at)}`}</small>
          <div>
            <button aria-expanded={expanded === e.id} onClick={() => setExpanded(expanded === e.id ? null : e.id)}>Evidence</button>
            {e.point && <button onClick={() => onPlace({ ...e.point!, name: e.label, incidentId: e.id })}>Locate</button>}
          </div>
          {expanded === e.id && <Evidence event={e} nodes={nodes} />}
        </article>)}
        {reports.length > limit && <button onClick={() => setLimit(limit + 20)}>Show more reports</button>}
      </div>
    </details>
  </div>;
}
