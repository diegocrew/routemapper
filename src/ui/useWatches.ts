import { useEffect, useState } from "react";
import { exposed, nearby, type Incident, type Network, type Place } from "../engine/incidents";
import type { BaseEdge } from "../engine/types";

export type Watch = { name: string } & ({ place: Place } | { legs: BaseEdge[] } | { node: string });
interface SavedWatch {
  watch: Watch;
  seen: Record<string, string>;
}
interface Inbox {
  watches: SavedWatch[];
  alerts: string[];
}
const KEY = "routemapper.watches.v1";
const matches = (watch: Watch, event: Incident, nodes: Network) => {
  if ("place" in watch) return nearby(event, watch.place, 100);
  if ("legs" in watch) return watch.legs.some((leg) => exposed(event, leg, nodes));
  const node = nodes.get(watch.node);
  return !!node && (event.rules.some((r) => r.target === "node" && r.key === node.id) || nearby(event, node, 30));
};

function signature(event: Incident) {
  if (event.warning) return JSON.stringify([event.status, event.label, event.warning.evidence.map((e) => [e.source, e.at, e.detail])]);
  return JSON.stringify([event.status, event.label, event.point?.lon, event.point?.lat, event.hazard?.radiusKm]);
}
function capture(watch: Watch, events: Incident[], nodes: Network) {
  return Object.fromEntries(events.filter((e) => matches(watch, e, nodes)).map((e) => [e.id, signature(e)]));
}

export function updateInbox(inbox: Inbox, events: Incident[], nodes: Network, now: number): Inbox {
  const alerts: string[] = [];
  const watches = inbox.watches.map(({ watch, seen }) => {
    const next: Record<string, string> = {};
    for (const e of events) {
      if (!matches(watch, e, nodes)) continue;
      next[e.id] = signature(e);
      if (seen[e.id] === next[e.id]) continue;
      alerts.push(`${new Date(now).toLocaleString()} · ${watch.name}: ${e.status} — ${e.label}`);
    }
    return { watch, seen: next };
  });
  return alerts.length ? { watches, alerts: [...alerts, ...inbox.alerts].slice(0, 50) } : inbox;
}

export function useWatches(events: Incident[], nodes: Network, now: number, ready: boolean) {
  const [error, setError] = useState("");
  const [inbox, setInbox] = useState<Inbox>({ watches: [], alerts: [] });
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const saved = JSON.parse(raw) as Inbox;
        if (!Array.isArray(saved.alerts) || !saved.alerts.every((a) => typeof a === "string") ||
          !Array.isArray(saved.watches) || !saved.watches.every(({ watch, seen }) => seen && typeof watch.name === "string" &&
            ("legs" in watch ? Array.isArray(watch.legs) && watch.legs.every((l) => nodes.has(l.from) && nodes.has(l.to))
              : "node" in watch ? nodes.has(watch.node) : Number.isFinite(watch.place.lat) && Number.isFinite(watch.place.lon)))) {
          throw new Error("Invalid watchlist");
        }
        setInbox(saved);
      }
      setLoaded(true);
    } catch (e) {
      setError(`Cannot load watchlist: ${e}`);
    }
  }, [nodes]);
  useEffect(() => {
    if (loaded && ready) setInbox((prev) => updateInbox(prev, events, nodes, now));
  }, [events, nodes, now, loaded, ready]);
  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(KEY, JSON.stringify(inbox));
    } catch (e) {
      setError(`Cannot save watchlist: ${e}`);
    }
  }, [inbox, loaded]);
  function watchButton(watch: Watch) {
    const id = JSON.stringify(watch);
    const exists = inbox.watches.some((s) => JSON.stringify(s.watch) === id);
    return {
      exists,
      toggle: () => setInbox((prev) => ({
        ...prev, watches: exists ? prev.watches.filter((s) => JSON.stringify(s.watch) !== id)
          : [...prev.watches, { watch, seen: capture(watch, events, nodes) }],
      })),
    };
  }
  return { ...inbox, error, watchButton, clear: () => setInbox((prev) => ({ ...prev, alerts: [] })) };
}
