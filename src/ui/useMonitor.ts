import { useEffect, useMemo, useRef, useState } from "react";
import { earthquakeZones, emscFeed, emscZones, mergeQuakes, USGS_FEED } from "../../tools/lib/earthquakes.mjs";
import { disasterZones, dropDuplicateCyclones, GDACS_FEED } from "../../tools/lib/disasters.mjs";
import { haversineKm } from "../engine/geo";
import { earlyWarnings, observations, operations, readNotices, standingRestrictions, type Network, type Notice, type Snapshot } from "../engine/incidents";
import { readSignals, type Signals } from "../engine/signals";
import { hazardZones } from "../engine/zones";
import { borderStatus } from "../engine/borderStatus";
import { zoneConditions } from "../engine/zoneConditions";
import type { Zone } from "../engine/types";
import feeds from "../data/feedStatus.json";
import ports from "../data/portActivity.json";

const bundled: Snapshot = { hazards: hazardZones, conditions: zoneConditions, borders: borderStatus, feeds: feeds as Snapshot["feeds"], ports };
const base = import.meta.env.BASE_URL;
const saved = "routemapper.bulletins";

export async function getJson(url: string): Promise<unknown> {
  const response = await fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

export function useMonitor(nodes: Network) {
  const [now, setNow] = useState(Date.now);
  const [snapshot, setSnapshot] = useState(bundled);
  const [signals, setSignals] = useState<Signals>();
  const [quakes, setQuakes] = useState<{ zones: Zone[]; at: number }>();
  const [emsc, setEmsc] = useState<{ zones: Zone[]; at: number }>();
  const [disasters, setDisasters] = useState<{ zones: Zone[]; at: number }>();
  const [notices, setNotices] = useState<Notice[]>([]);
  const [checked, setChecked] = useState<number>();
  const [ready, setReady] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const refreshNow = useRef<() => void>(() => {});
  useEffect(() => {
    let active = true;
    const error = (name: string, message: string) => {
      if (active) setErrors((prev) => ({ ...prev, [name]: message }));
    };
    let history: Notice[] = [];
    try {
      history = readNotices(JSON.parse(localStorage.getItem(saved) ?? "[]"), nodes, Date.now());
      setNotices(history);
    } catch (e) {
      error("Saved bulletins", String(e));
    }
    async function poll(name: string, url: string, apply: (data: unknown) => void) {
      try {
        const data = await getJson(url);
        if (!active) return;
        apply(data);
        error(name, "");
      } catch (e) {
        error(name, String(e));
      }
    }
    let pending = false;
    async function refresh() {
      if (pending) return;
      pending = true;
      setNow(Date.now());
      const bulletins = poll("Operations", `${base}operations.json`, (data) => {
        const next = readNotices(data, nodes, Date.now());
        for (const n of next) {
          if (!history.some((old) => JSON.stringify(old) === JSON.stringify(n))) history.push(n);
        }
        setNotices([...history]);
        const at = Date.now();
        setChecked(at);
        setNow(at);
        try {
          localStorage.setItem(saved, JSON.stringify(history));
        } catch (e) {
          error("Bulletin storage", String(e));
        }
      });
      const usgs = poll("USGS", USGS_FEED, (data) => setQuakes({ zones: earthquakeZones(data), at: Date.now() }));
      const backup = poll("EMSC", emscFeed(Date.now()), (data) => setEmsc({ zones: emscZones(data), at: Date.now() }));
      const gdacs = poll("GDACS", GDACS_FEED, (data) => setDisasters({ zones: disasterZones(data), at: Date.now() }));
      const published = poll("Published feeds", `${base}monitor.json`, (data) => {
        const s = data as Snapshot;
        if (!Array.isArray(s?.hazards) || !Array.isArray(s.conditions) || !Array.isArray(s.borders)
          || !Array.isArray(s.ports?.ports) || !Array.isArray(s.feeds?.sources)) throw new Error("Invalid monitor snapshot");
        setSnapshot(s);
      });
      const warnings = poll("Early warnings", `${base}signals.json`, (data) => setSignals(readSignals(data)));
      await Promise.all([bulletins, usgs, backup, gdacs, published, warnings]);
      if (active) setReady(true);
      pending = false;
    }
    refreshNow.current = refresh;
    void refresh();
    const timer = setInterval(refresh, 180_000);
    const clock = setInterval(() => setNow(Date.now()), 30_000);
    return () => { active = false; clearInterval(timer); clearInterval(clock); };
  }, [nodes]);
  const current = useMemo(() => {
    let { hazards } = snapshot;
    const sources = snapshot.feeds.sources.map((s) => {
      const live = s.id === "usgs" ? quakes : s.id === "emsc" ? emsc : s.id === "gdacs" ? disasters : undefined;
      if (!live || (s.lastSuccessAt && Date.parse(s.lastSuccessAt) > live.at)) return s;
      const expiresAt = new Date(live.at + 600_000).toISOString();
      const prefix = s.id === "usgs" ? "quake_" : `${s.id}_`;
      hazards = [...hazards.filter((z) => !z.id.startsWith(prefix)), ...live.zones.map((z) => ({ ...z, activeUntil: expiresAt }))];
      return { ...s, status: "ok" as const, lastSuccessAt: new Date(live.at).toISOString(), expiresAt, retainedZones: 0, error: undefined };
    });
    return { ...snapshot, hazards: dropDuplicateCyclones(mergeQuakes(hazards), haversineKm), feeds: { ...snapshot.feeds, sources } };
  }, [snapshot, quakes, emsc, disasters]);
  const live = useMemo(() => [...operations(notices, nodes, now), ...standingRestrictions(nodes)], [notices, nodes, now]);
  const events = useMemo(() => {
    const all = [...live, ...earlyWarnings(signals?.warnings ?? [], nodes, now), ...observations(current, nodes, now)];
    return all.sort((a, b) => (Date.parse(b.at) || 0) - (Date.parse(a.at) || 0));
  }, [live, current, nodes, now, signals]);
  return {
    events, live, signals, checked, errors, now, notices, ready, feeds: current.feeds, hazards: current.hazards, ports: current.ports,
    refresh: () => refreshNow.current(),
  };
}
