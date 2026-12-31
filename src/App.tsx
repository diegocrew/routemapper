import { useMemo, useState } from "react";
import { MapView } from "./map/MapView";
import { Monitor } from "./ui/Monitor";
import { useMonitor } from "./ui/useMonitor";
import { exposed, operations, type Place } from "./engine/incidents";
import { useCyberReports } from "./map/cyber";
import { ControlPanel } from "./ui/ControlPanel";
import { MapLegend } from "./ui/MapLegend";
import { createRouteEngine } from "./engine/pathfinder";
import { resolveCargo } from "./engine/cargo";
import { applyMarketRates, marketFactors, marketSeries } from "./engine/marketRates";
import { SECURITY_ALERT_THRESHOLD } from "./engine/indices";
import type { CargoClass, CargoHandlingConfig, CostsConfig, GeoNode, BaseEdge, Mode, RouteOption } from "./engine/types";
import { createFormat, FormatContext, loadSettings, saveSettings, type Settings } from "./ui/settings";
import nodesData from "./data/nodes.json";
import militaryBasesData from "./data/militaryBases.json";
import edgesData from "./data/edges.json";
import costsData from "./data/costs.config.json";
import "./App.css";

// Hand-curated hubs plus every military installation imported from Wikidata by tools/fetchMilitaryBases.mjs.
const nodes = [...(nodesData as GeoNode[]), ...(militaryBasesData as GeoNode[])];
const network = new Map(nodes.map((n) => [n.id, n]));
const edges = edgesData as BaseEdge[];
const baseCosts = costsData as CostsConfig;
const marketNow = marketFactors(baseCosts.market, marketSeries, Date.now());
const costs = applyMarketRates(baseCosts, marketNow);
const ALL_MODES: Mode[] = ["sea", "air", "rail", "truck"];

const handlingLabel = (cfg: CargoHandlingConfig, cargoClass: CargoClass) =>
  (cargoClass === "military" && cfg.militaryLabel) || cfg.label;

function App() {
  const monitor = useMonitor(network);
  const [place, setPlace] = useState<Place | null>(null);
  const [inspect, setInspect] = useState(false);
  const engine = useMemo(() => {
    // Read by the browser test, to tell engine start-up apart from the map's.
    const start = performance.now();
    const built = createRouteEngine(nodes, edges, costs);
    performance.measure("route-engine", { start });
    return built;
  }, []);

  // Display only: the engine always works in euros, kilometres and tonnes.
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const format = useMemo(() => createFormat(settings), [settings]);
  const changeSettings = (next: Settings) => {
    setSettings(next);
    saveSettings(next);
  };

  const [originId, setOriginIdRaw] = useState<string | null>(null);
  const [destinationId, setDestinationIdRaw] = useState<string | null>(null);
  const [waypointIds, setWaypointIds] = useState<string[]>([]);
  const [allowedModes, setAllowedModes] = useState<Set<Mode>>(new Set(ALL_MODES));
  const [cargoClass, setCargoClass] = useState<CargoClass>("civilian");
  const [handling, setHandling] = useState<string[]>([]);
  // One control drives both: the calendar date is what hazard forecasts are checked against, and its month is what seasonal ice/closures key on.
  const [departureDate, setDepartureDate] = useState<string>(() => new Date().toISOString().slice(0, 10));
  const month = new Date(`${departureDate}T00:00:00Z`).getUTCMonth() + 1;
  const [weightTonnes, setWeightTonnes] = useState<number>(costs.cargo.defaultTonnes);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [preferSafety, setPreferSafety] = useState(false);
  const [includeOptIn, setIncludeOptIn] = useState(false);
  // Hazard kinds switched off from the legend. Display only — routing still
  // sees every hazard. Wildfires outnumber the rest by orders of magnitude, so
  // they start hidden.
  const [hiddenHazardKinds, setHiddenHazardKinds] = useState<string[]>(["wildfire"]);
  const toggleHazardKind = (kind: string) =>
    setHiddenHazardKinds((prev) => (prev.includes(kind) ? prev.filter((k) => k !== kind) : [...prev, kind]));
  // Off until asked for: the geometry is only downloaded the first time it is shown.
  const [showCables, setShowCables] = useState(false);
  const cyber = useCyberReports();
  // Civilian cargo can't be routed to a military site at all, so for the
  // default load the installations are a thousand-odd red dots over the trunk
  // network that nothing can use. Switching cargo class resets this to what
  // that class can actually reach; the map's own switch overrides it after.
  const [showMilitary, setShowMilitary] = useState(
    () => resolveCargo(costs, "civilian", []).allowMilitaryNodes === true,
  );

  // A location can only hold one role at a time, so claiming a new role clears any other it was previously assigned.
  const setOriginId = (id: string | null) => {
    setWaypointIds((prev) => prev.filter((w) => w !== id));
    setDestinationIdRaw((prev) => (prev === id ? null : prev));
    setOriginIdRaw(id);
    setSelectedKey(null);
  };
  const setDestinationId = (id: string | null) => {
    setWaypointIds((prev) => prev.filter((w) => w !== id));
    setOriginIdRaw((prev) => (prev === id ? null : prev));
    setDestinationIdRaw(id);
    setSelectedKey(null);
  };
  const addWaypoint = (id: string) => {
    if (id === originId || id === destinationId || waypointIds.includes(id)) return;
    setWaypointIds((prev) => [...prev, id]);
    setSelectedKey(null);
  };
  const removeWaypoint = (id: string) => {
    setWaypointIds((prev) => prev.filter((w) => w !== id));
    setSelectedKey(null);
  };

  const cargoRule = resolveCargo(costs, cargoClass, handling);
  const planningAt = Math.max(monitor.now, Date.parse(departureDate));
  const operational = useMemo(() => operations(monitor.notices, network, planningAt), [monitor.notices, planningAt]);
  const request = useMemo(() => ({
    originId: originId ?? "", destinationId: destinationId ?? "", waypointIds, allowedModes: [...allowedModes],
    cargoClass, handling, month, departureDate, weightTonnes, includeOptIn,
    avoid: operational.filter((e) => e.status === "closed" || e.status === "conflicting").flatMap((e) => e.rules),
  }), [originId, destinationId, waypointIds, allowedModes, cargoClass, handling, month, departureDate, weightTonnes, includeOptIn, operational]);

  // The pickers follow the map: hidden installations aren't offered either.
  // A site already holding a role stays listed, or the select would show an
  // empty selection for a stop that is still very much set.
  const pickerNodes = useMemo(() => {
    if (showMilitary) return nodes;
    const inUse = new Set([originId, destinationId, ...waypointIds].filter((id) => id !== null));
    return nodes.filter((n) => n.kind !== "military" || inUse.has(n.id));
  }, [showMilitary, originId, destinationId, waypointIds]);

  // A safer routing is worked out up front so the offer is only made when one
  // actually exists — when the risk is the origin or destination itself, no
  // amount of rerouting helps and there is nothing to offer. Protected
  // transport skips the offer and gets the safest option outright.
  const { baseOptions, saferOption } = useMemo(() => {
    if (!originId || !destinationId || originId === destinationId) {
      return { baseOptions: [] as RouteOption[], saferOption: null as RouteOption | null };
    }
    const baseOptions = engine.computeRoutes(request);
    const bestSecurity = Math.max(0, ...baseOptions.map((o) => o.securityScore));
    if (baseOptions.length === 0 || (!cargoRule.alwaysSafest && bestSecurity >= SECURITY_ALERT_THRESHOLD)) {
      return { baseOptions, saferOption: null };
    }
    const safer = engine.computeRoutes({ ...request, preferSafety: true }).find((o) => o.key === "safest");
    return { baseOptions, saferOption: safer && safer.securityScore > bestSecurity ? safer : null };
  }, [engine, originId, destinationId, request, cargoRule.alwaysSafest]);
  const visibleOptions = (preferSafety || cargoRule.alwaysSafest) && saferOption ? [...baseOptions, saferOption] : baseOptions;
  const routeOptions = visibleOptions.map((option) => {
    const notices = operational.filter((e) => e.status !== "reopened" && option.legs.some((leg) => exposed(e, leg, network)));
    if (!notices.length) return option;
    return { ...option, checks: [...option.checks, ...notices.map((e) =>
      `${e.status === "unverified" ? "Notice expired; verify access" : "Disruption"}: ${e.label} (${e.source})`)] };
  });

  // "No route" is nearly always a rule the user set rather than a gap in the
  // network, so say which one instead of leaving them to guess.
  const noRouteReason = useMemo(() => {
    if (routeOptions.length > 0 || !originId || !destinationId || originId === destinationId) return null;
    const stops = [originId, ...waypointIds, destinationId].map((id) => nodes.find((n) => n.id === id));
    if (!cargoRule.allowMilitaryNodes && stops.some((n) => n?.kind === "military")) {
      return "That is a restricted military site — only Military cargo may be routed to it.";
    }
    if (request.avoid.length && engine.computeRoutes({ ...request, avoid: [] }).length) {
      return "No alternative found around closed or disputed links. See What changed? for details.";
    }
    if (handling.length === 0) return null;
    if (engine.computeRoutes({ ...request, handling: [] }).length === 0) return null;
    const blocking = handling.filter((id) => engine.computeRoutes({ ...request, handling: [id] }).length === 0);
    if (blocking.length === 0) return null;

    const rules = blocking.map((id) => handlingLabel(costs.cargoHandling[id], cargoClass)).join(" and ");
    const barred = resolveCargo(costs, cargoClass, blocking)
      .excludeModes.map((m) => costs.modes[m].label.toLowerCase())
      .join(" or ");
    return `${rules} cannot travel by ${barred}, and nothing else connects these stops.`;
  }, [engine, routeOptions.length, originId, destinationId, waypointIds, request, cargoClass, cargoRule.allowMilitaryNodes, handling]);

  const activeKey = routeOptions.some((o) => o.key === selectedKey) ? selectedKey : (routeOptions[0]?.key ?? null);
  const selectedRoute = routeOptions.find((o) => o.key === activeKey) ?? null;

  const cargoClassLabels = {
    civilian: costs.cargoClasses.civilian.label,
    military: costs.cargoClasses.military.label,
  };
  const handlingOptions = Object.entries(costs.cargoHandling).map(([key, cfg]) => ({
    key,
    label: handlingLabel(cfg, cargoClass),
  }));

  const roleOf = (id: string): "origin" | "destination" | "waypoint" | null => {
    if (id === originId) return "origin";
    if (id === destinationId) return "destination";
    if (waypointIds.includes(id)) return "waypoint";
    return null;
  };

  const handleToggleMode = (mode: Mode) => {
    setAllowedModes((prev) => {
      const next = new Set(prev);
      if (next.has(mode)) {
        if (next.size === 1) return prev;
        next.delete(mode);
      } else {
        next.add(mode);
      }
      return next;
    });
  };

  return (
    <FormatContext value={format}>
    <div className="app">
      <MapView
        hazards={monitor.hazards}
        operations={monitor.live}
        inspect={inspect}
        place={place}
        onInspect={(point) => { setPlace(point); setInspect(false); }}
        cyberReports={cyber.reports}
        nodes={nodes}
        originId={originId}
        destinationId={destinationId}
        waypointIds={waypointIds}
        route={selectedRoute}
        hiddenHazardKinds={hiddenHazardKinds}
        showMilitary={showMilitary}
        showCables={showCables}
        onSelectNode={setSelectedNodeId}
      />
      <MapLegend
        hazardZones={monitor.hazards}
        feedStatus={monitor.feeds}
        cyber={cyber}
        showMilitary={showMilitary}
        onToggleMilitary={() => setShowMilitary((prev) => !prev)}
        hiddenHazardKinds={hiddenHazardKinds}
        onToggleHazardKind={toggleHazardKind}
        showCables={showCables}
        onToggleCables={() => setShowCables((prev) => !prev)}
      />
      <ControlPanel
        notices={monitor.live}
        feeds={monitor.feeds}
        monitor={<Monitor data={monitor} nodes={network} engine={engine} request={request} route={selectedRoute}
          place={place} onPlace={setPlace} inspect={inspect} onInspect={setInspect} operations={operational} />}
        settings={settings}
        onSettingsChange={changeSettings}
        marketFactors={marketNow}
        marketReference={baseCosts.market.reference.label}
        nodes={nodes}
        pickerNodes={pickerNodes}
        originId={originId}
        destinationId={destinationId}
        onSetOrigin={setOriginId}
        onSetDestination={setDestinationId}
        onSwap={() => {
          const prevOrigin = originId;
          setOriginIdRaw(destinationId);
          setDestinationIdRaw(prevOrigin);
          setSelectedKey(null);
        }}
        onClear={() => {
          setOriginIdRaw(null);
          setDestinationIdRaw(null);
          setWaypointIds([]);
          setSelectedKey(null);
        }}
        waypointIds={waypointIds}
        onRemoveWaypoint={removeWaypoint}
        onAddWaypoint={addWaypoint}
        allowedModes={allowedModes}
        onToggleMode={handleToggleMode}
        onSetModes={(modes) => setAllowedModes(new Set(modes))}
        cargoClass={cargoClass}
        cargoClassLabels={cargoClassLabels}
        onCargoClassChange={(next) => {
          setCargoClass(next);
          setShowMilitary(resolveCargo(costs, next, handling).allowMilitaryNodes === true);
          setPreferSafety(false);
          setSelectedKey(null);
        }}
        handling={handling}
        handlingOptions={handlingOptions}
        onToggleHandling={(key) => {
          setHandling((prev) => (prev.includes(key) ? prev.filter((h) => h !== key) : [...prev, key]));
          setPreferSafety(false);
          setSelectedKey(null);
        }}
        departureDate={departureDate}
        onDepartureDateChange={(next) => {
          setDepartureDate(next);
          setSelectedKey(null);
        }}
        includeOptIn={includeOptIn}
        onIncludeOptInChange={(next) => {
          setIncludeOptIn(next);
          setSelectedKey(null);
        }}
        weightTonnes={weightTonnes}
        onWeightChange={(next) => {
          setWeightTonnes(next);
          setSelectedKey(null);
        }}
        routeOptions={routeOptions}
        selectedKey={activeKey}
        onSelectOption={setSelectedKey}
        noRouteReason={noRouteReason}
        saferAvailable={saferOption !== null}
        safetyRequested={preferSafety || cargoRule.alwaysSafest === true}
        onRequestSafer={() => {
          setPreferSafety(true);
          setSelectedKey("safest");
        }}
        selectedRoute={selectedRoute}
        getNodeInfo={engine.getNodeInfo}
        selectedNodeId={selectedNodeId}
        onCloseSelectedNode={() => setSelectedNodeId(null)}
        roleOf={roleOf}
        onSetOriginFromDetails={(id) => {
          setOriginId(id);
          setSelectedNodeId(null);
        }}
        onSetDestinationFromDetails={(id) => {
          setDestinationId(id);
          setSelectedNodeId(null);
        }}
        onAddWaypointFromDetails={(id) => {
          addWaypoint(id);
          setSelectedNodeId(null);
        }}
      />
    </div>
    </FormatContext>
  );
}

export default App;
