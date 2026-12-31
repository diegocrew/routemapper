import { useEffect, useRef } from "react";
import * as maplibregl from "maplibre-gl";
import type { Map as MLMap, MapLayerMouseEvent } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoNode, Zone } from "../engine/types";
import type { RouteOption } from "../engine/types";
import { HAZARD_COLOR, HAZARD_KIND_COLORS, KIND_COLORS, MODE_COLORS } from "./modeStyle";
import { DATA_ATTRIBUTION } from "./attribution";
import { addCyberLayer, CYBER_LAYER, type CyberReport } from "./cyber";
import { useFormat } from "../ui/settings";
import { zonePoint, type Incident, type Place } from "../engine/incidents";
import { getZone } from "../engine/zones";

// MapLibre resolves its worker script relative to its own module's runtime
// `import.meta.url`, which Rollup can't statically follow — so in a
// production build the worker file never gets emitted, and the map silently
// never renders (no error, just a black canvas). `maplibre-gl-worker.mjs`
// itself statically imports a sibling `./maplibre-gl-shared.mjs`, so a
// hashed/relocated Vite asset copy (`?url`) breaks that relative import too —
// both files are copied verbatim into public/ (unhashed, side by side, same
// filenames as in the package) so that relative import keeps resolving, and
// referenced here via BASE_URL so the path is correct under any base path.
maplibregl.setWorkerUrl(`${import.meta.env.BASE_URL}maplibre-gl-worker.mjs`);

const BASEMAP_STYLE = "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json";

const NODES_SOURCE = "rm-nodes";
const NODES_LAYER = "rm-nodes-circle";
const NODES_LABEL_LAYER = "rm-nodes-label";
const SELECTED_SOURCE = "rm-selected";
const SELECTED_LAYER = "rm-selected-circle";
const ROUTE_SOURCE = "rm-route";
const ROUTE_LAYER = "rm-route-line";
const ROUTE_CASING_LAYER = "rm-route-casing";
const HAZARDS_SOURCE = "rm-hazards";
const NOTICE_AREAS = "rm-notice-areas";
const HAZARDS_FILL_LAYER = "rm-hazards-fill";
const HAZARDS_OUTLINE_LAYER = "rm-hazards-outline";
const HAZARDS_POINT_LAYER = "rm-hazards-point";
const FIRES_FILL_LAYER = "rm-fires-fill";
const FIRES_OUTLINE_LAYER = "rm-fires-outline";
const FIRES_POINT_LAYER = "rm-fires-point";
const CABLES_SOURCE = "rm-cables";
const CABLES_LAYER = "rm-cables-line";
const CABLES_HOVER_LAYER = "rm-cables-hover";
const CABLES_HIT_LAYER = "rm-cables-hit";
const LANDINGS_SOURCE = "rm-landings";
const LANDINGS_LAYER = "rm-landings-circle";
const CABLE_LAYERS = [CABLES_LAYER, CABLES_HOVER_LAYER, CABLES_HIT_LAYER, LANDINGS_LAYER];
const NODE_LAYERS = [NODES_LAYER, NODES_LABEL_LAYER];

const IS_WILDFIRE: maplibregl.ExpressionSpecification = ["==", ["get", "kind"], "wildfire"];
const NOT_WILDFIRE: maplibregl.ExpressionSpecification = ["!=", ["get", "kind"], "wildfire"];

/**
 * Wildfires outnumber every other hazard about two hundred to one, so they are
 * drawn in their own layers (under the rest) — but which kinds show at all is
 * one list, switched per kind from the legend.
 */
const HAZARD_LAYER_FILTERS: [string, maplibregl.ExpressionSpecification][] = [
  [HAZARDS_FILL_LAYER, ["all", ["==", ["geometry-type"], "Polygon"], NOT_WILDFIRE]],
  [HAZARDS_OUTLINE_LAYER, ["all", ["==", ["geometry-type"], "Polygon"], NOT_WILDFIRE]],
  [HAZARDS_POINT_LAYER, ["all", ["==", ["geometry-type"], "Point"], NOT_WILDFIRE]],
  [FIRES_FILL_LAYER, ["all", ["==", ["geometry-type"], "Polygon"], IS_WILDFIRE]],
  [FIRES_OUTLINE_LAYER, ["all", ["==", ["geometry-type"], "Polygon"], IS_WILDFIRE]],
  [FIRES_POINT_LAYER, ["all", ["==", ["geometry-type"], "Point"], IS_WILDFIRE]],
];

const withHiddenKinds = (
  base: maplibregl.ExpressionSpecification,
  hidden: string[],
): maplibregl.ExpressionSpecification =>
  hidden.length === 0 ? base : ["all", base, ["!", ["in", ["get", "kind"], ["literal", hidden]]]];
// Installations outnumber every other kind roughly ten to one, and civilian
// cargo can't route to one at all — so for a civilian load they are noise, and
// come off the map entirely rather than just fading at low zoom.
const NOT_MILITARY: maplibregl.ExpressionSpecification = ["!=", ["get", "kind"], "military"];
const isPolygon: maplibregl.ExpressionSpecification = ["==", ["geometry-type"], "Polygon"];
const isPoint: maplibregl.ExpressionSpecification = ["==", ["geometry-type"], "Point"];

const hazardColorByKind: maplibregl.ExpressionSpecification = [
  "match",
  ["get", "kind"],
  "wildfire",
  HAZARD_KIND_COLORS.wildfire,
  "cyclone",
  HAZARD_KIND_COLORS.cyclone,
  "flood",
  HAZARD_KIND_COLORS.flood,
  "volcano",
  HAZARD_KIND_COLORS.volcano,
  "navwarning",
  HAZARD_KIND_COLORS.navwarning,
  "conflict",
  HAZARD_KIND_COLORS.conflict,
  "ash",
  HAZARD_KIND_COLORS.ash,
  "gnss",
  HAZARD_KIND_COLORS.gnss,
  "weather",
  HAZARD_KIND_COLORS.weather,
  "shipattack",
  HAZARD_KIND_COLORS.shipattack,
  "tsunami",
  HAZARD_KIND_COLORS.tsunami,
  HAZARD_COLOR,
];

interface MapViewProps {
  hazards: Zone[];
  operations: Incident[];
  inspect: boolean;
  place: Place | null;
  onInspect: (point: Place) => void;
  nodes: GeoNode[];
  originId: string | null;
  destinationId: string | null;
  waypointIds: string[];
  route: RouteOption | null;
  /** Hazard kinds switched off in the legend; display only, routing still sees them. */
  hiddenHazardKinds: string[];
  showMilitary: boolean;
  showCables: boolean;
  cyberReports: CyberReport[];
  onSelectNode: (id: string) => void;
}

function nodesToGeoJSON(nodes: GeoNode[]) {
  return {
    type: "FeatureCollection" as const,
    features: nodes.map((n) => ({
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: [n.lon, n.lat] },
      properties: { id: n.id, name: n.name, kind: n.kind, country: n.country },
    })),
  };
}

function selectedToGeoJSON(nodes: GeoNode[], originId: string | null, destinationId: string | null, waypointIds: string[]) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const features = [];
  const origin = originId ? byId.get(originId) : undefined;
  const destination = destinationId ? byId.get(destinationId) : undefined;
  if (origin) {
    features.push({
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: [origin.lon, origin.lat] },
      properties: { role: "origin" },
    });
  }
  if (destination) {
    features.push({
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: [destination.lon, destination.lat] },
      properties: { role: "destination" },
    });
  }
  for (const id of waypointIds) {
    const wp = byId.get(id);
    if (!wp) continue;
    features.push({
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: [wp.lon, wp.lat] },
      properties: { role: "waypoint" },
    });
  }
  return { type: "FeatureCollection" as const, features };
}

const DEM_SOURCE = "rm-dem";
const TERRAIN_DEM_SOURCE = "rm-dem-terrain";
const HILLSHADE_LAYER = "rm-hillshade";

const DEM_TILES = {
  type: "raster-dem" as const,
  tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
  encoding: "terrarium" as const,
  tileSize: 256,
  maxzoom: 12,
  attribution:
    '<a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md">Tilezen Joerd terrain</a>',
};

/**
 * The dark basemap is deliberately flat, which reads as an empty void at world
 * zoom. A shaded relief underlay brings out mountain ranges, and the basemap's
 * own river lines are widened and lifted out of near-black so continents read
 * as terrain rather than silhouettes.
 */
function addTerrainAndWater(map: MLMap) {
  map.addSource(DEM_SOURCE, DEM_TILES);
  // MapLibre wants 3D terrain on its own source so the two don't share a tile cache.
  map.addSource(TERRAIN_DEM_SOURCE, DEM_TILES);

  map.addLayer(
    {
      id: HILLSHADE_LAYER,
      type: "hillshade",
      source: DEM_SOURCE,
      paint: {
        "hillshade-exaggeration": 0.6,
        "hillshade-shadow-color": "#04060a",
        "hillshade-highlight-color": "#8aa3bd",
        "hillshade-accent-color": "#24384c",
        "hillshade-illumination-direction": 315,
      },
    },
    map.getLayer("water") ? "water" : undefined,
  );

  if (map.getLayer("waterway")) {
    map.setPaintProperty("waterway", "line-color", "#3f6b8f");
    map.setPaintProperty("waterway", "line-width", [
      "interpolate",
      ["linear"],
      ["zoom"],
      3,
      0.6,
      6,
      1,
      10,
      1.6,
      16,
      3,
    ]);
    map.setLayerZoomRange("waterway", 2, 24);
  }
  if (map.getLayer("water")) map.setPaintProperty("water", "fill-color", "#16222c");

  // Globe removes Mercator's polar distortion and draws Pacific lanes as the
  // short hop they really are; the sky gives it an atmosphere at the limb.
  map.setProjection({ type: "globe" });
  map.setSky({
    "sky-color": "#0a1626",
    "horizon-color": "#2b4a6b",
    "fog-color": "#0b1220",
    "fog-ground-blend": 0.6,
    "horizon-fog-blend": 0.7,
    "sky-horizon-blend": 0.85,
    "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 0.9, 5, 0.4, 7, 0],
  });
}

/**
 * Splits a leg where it crosses the antimeridian. MapLibre wraps each vertex
 * into [-180, 180] on its own, so a Pacific crossing left in one piece is drawn
 * as a straight line back across every continent instead of over the dateline.
 */
function splitAtAntimeridian(coordinates: number[][]): number[][][] {
  const wrap = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;
  const parts: number[][][] = [];
  let current: number[][] = [];

  for (const [rawLon, lat] of coordinates) {
    const lon = wrap(rawLon);
    const previous = current[current.length - 1];
    if (previous && Math.abs(lon - previous[0]) > 180) {
      const eastward = lon < previous[0];
      const edge = eastward ? 180 : -180;
      const span = lon + (eastward ? 360 : -360) - previous[0];
      const crossLat = previous[1] + (lat - previous[1]) * ((edge - previous[0]) / span);
      current.push([edge, crossLat]);
      parts.push(current);
      current = [[-edge, crossLat]];
    }
    current.push([lon, lat]);
  }
  if (current.length > 1) parts.push(current);
  return parts;
}

const HAZARD_RING_POINTS = 18;

/** Hazard radii top out around 350 km, small enough that a degree-space ellipse is indistinguishable from a true geodesic circle on screen. */
function hazardRing(zone: Zone, center: [number, number]): [number, number][] {
  if (zone.polygon) return zone.polygon;
  const [lon, lat] = center;
  const dLat = (zone.radiusKm ?? 0) / 111.32;
  const dLon = dLat / Math.max(Math.cos((lat * Math.PI) / 180), 0.05);
  const ring: [number, number][] = [];
  for (let i = 0; i < HAZARD_RING_POINTS; i++) {
    const angle = (2 * Math.PI * i) / HAZARD_RING_POINTS;
    ring.push([lon + dLon * Math.cos(angle), lat + dLat * Math.sin(angle)]);
  }
  ring.push(ring[0]);
  return ring;
}

function noticeAreas(events: Incident[]) {
  return { type: "FeatureCollection" as const, features: events.flatMap((event) => {
    const rule = event.rules[0];
    const ring = rule.target === "zone" && getZone(rule.key)?.polygon;
    if (!ring || !event.point) return [];
    return [{
      type: "Feature" as const,
      geometry: { type: "Polygon" as const, coordinates: [[...ring, ring[0]]] },
      properties: { id: event.id, label: event.label, status: event.status, lon: event.point.lon, lat: event.point.lat },
    }];
  }) };
}

function hazardsToGeoJSON(hazardZones: Zone[]) {
  const features = [];
  for (const zone of hazardZones) {
    if (zone.access !== "hazard") continue;
    const point = zonePoint(zone);
    if (!point) continue;
    const center: [number, number] = [point.lon, point.lat];
    const properties = { id: zone.id, label: zone.label, kind: zone.hazardKind ?? "hazard", lon: point.lon, lat: point.lat };
    features.push({
      type: "Feature" as const,
      geometry: { type: "Polygon" as const, coordinates: [hazardRing(zone, center)] },
      properties,
    });
    // A 15-75 km footprint is well under a pixel wide at world zoom, so the
    // real extent alone leaves the map looking empty; a marker at the centre
    // keeps hazards visible until you are zoomed in enough to see the circle.
    features.push({
      type: "Feature" as const,
      geometry: { type: "Point" as const, coordinates: center },
      properties,
    });
  }
  return { type: "FeatureCollection" as const, features };
}

function routeToGeoJSON(nodes: GeoNode[], route: RouteOption | null) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const features = (route?.legs ?? []).flatMap((leg) => {
    const from = byId.get(leg.from);
    const to = byId.get(leg.to);
    if (!from || !to) return [];
    const parts = splitAtAntimeridian([
      [from.lon, from.lat],
      ...(leg.via ?? []),
      [to.lon, to.lat],
    ]);
    return [
      {
        type: "Feature" as const,
        geometry:
          parts.length === 1
            ? { type: "LineString" as const, coordinates: parts[0] }
            : { type: "MultiLineString" as const, coordinates: parts },
        properties: { mode: leg.mode },
      },
    ];
  });
  return { type: "FeatureCollection" as const, features };
}

/** A hub like Singapore or Marseille would otherwise fill the screen with names. */
const MAX_LISTED = 14;
const listed = (names: string[]) =>
  names.length <= MAX_LISTED ? names.join(" · ") : `${names.slice(0, MAX_LISTED).join(" · ")} · and ${names.length - MAX_LISTED} more`;

/**
 * Shows or hides the undersea cables and their landing points, fetching them
 * the first time they are wanted. They are their own bundle chunk, so a visitor
 * who never asks for them never downloads them.
 */
async function setCablesVisible(map: MLMap, isWanted: () => boolean) {
  if (!map.getSource(CABLES_SOURCE)) {
    if (!isWanted()) return;
    const { default: data } = await import("../data/submarineCables.json");
    // The switch may have been flipped back, or the map removed, while that loaded.
    if (!isWanted()) return;
    if (!map.getSource(CABLES_SOURCE)) addCableLayers(map, data as CableData);
  }
  for (const layer of CABLE_LAYERS) map.setLayoutProperty(layer, "visibility", isWanted() ? "visible" : "none");
}

interface CableData {
  landingPoints: { name: string; at: number[] }[];
  cables: {
    name: string;
    color: string;
    length: string | null;
    ready: string | null;
    /** Indexes into `landingPoints`. */
    landings: number[];
    paths: number[][][];
  }[];
}

function addCableLayers(map: MLMap, { cables, landingPoints }: CableData) {
  const cablesAt = landingPoints.map((): string[] => []);
  for (const cable of cables) for (const i of cable.landings) cablesAt[i].push(cable.name);

  map.addSource(CABLES_SOURCE, {
    type: "geojson",
    data: {
      type: "FeatureCollection",
      features: cables.map((cable) => ({
        type: "Feature",
        geometry: { type: "MultiLineString", coordinates: cable.paths.flatMap(splitAtAntimeridian) },
        properties: {
          name: cable.name,
          color: cable.color,
          label:
            `${[cable.name, cable.length, cable.ready && `ready for service ${cable.ready}`].filter(Boolean).join(", ")}\n` +
            `Lands at: ${listed(cable.landings.map((i) => landingPoints[i].name))}`,
        },
      })),
    },
  });
  map.addSource(LANDINGS_SOURCE, {
    type: "geojson",
    data: {
      type: "FeatureCollection",
      features: landingPoints.map((point, i) => ({
        type: "Feature",
        geometry: { type: "Point", coordinates: point.at },
        properties: { label: `${point.name}\nCables: ${listed(cablesAt[i])}` },
      })),
    },
  });

  // All under the hazards and the route: context, never in the way of either.
  const layers: maplibregl.LayerSpecification[] = [
    {
      id: CABLES_LAYER,
      type: "line",
      source: CABLES_SOURCE,
      paint: {
        "line-color": ["get", "color"],
        "line-width": ["interpolate", ["linear"], ["zoom"], 1.5, 0.9, 6, 2],
        "line-opacity": 0.75,
      },
    },
    {
      id: CABLES_HOVER_LAYER,
      type: "line",
      source: CABLES_SOURCE,
      filter: ["==", ["get", "name"], ""],
      paint: { "line-color": "#f8fafc", "line-width": 3 },
    },
    // Invisible and wide: a one-pixel line is nearly impossible to point at.
    {
      id: CABLES_HIT_LAYER,
      type: "line",
      source: CABLES_SOURCE,
      paint: { "line-color": "#000000", "line-opacity": 0, "line-width": 8 },
    },
    {
      id: LANDINGS_LAYER,
      type: "circle",
      source: LANDINGS_SOURCE,
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1.5, 1, 4, 2.5, 8, 5],
        "circle-color": "#0f172a",
        "circle-stroke-color": "#cbd5e1",
        "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 1.5, 0.5, 4, 1.2],
      },
    },
  ];
  for (const layer of layers) map.addLayer(layer, HAZARDS_FILL_LAYER);

  const highlight = (name: string) => map.setFilter(CABLES_HOVER_LAYER, ["==", ["get", "name"], name]);
  map.on("mousemove", CABLES_HIT_LAYER, (e) => highlight(String(e.features?.[0]?.properties?.name ?? "")));
  map.on("mouseleave", CABLES_HIT_LAYER, () => highlight(""));
}

export function MapView({ nodes, originId, destinationId, waypointIds, route, hiddenHazardKinds, showMilitary, showCables, cyberReports, onSelectNode,
  hazards, operations, place, inspect, onInspect }: MapViewProps) {
  const monitorRef = useRef({ hazards, operations, inspect, onInspect });
  monitorRef.current = { hazards, operations, inspect, onInspect };
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MLMap | null>(null);
  const loadedRef = useRef(false);
  const onSelectNodeRef = useRef(onSelectNode);
  onSelectNodeRef.current = onSelectNode;
  // The map finishes loading after the first render, so the layers need the switches' current values when they are created.
  const hiddenHazardKindsRef = useRef(hiddenHazardKinds);
  hiddenHazardKindsRef.current = hiddenHazardKinds;
  const showMilitaryRef = useRef(showMilitary);
  showMilitaryRef.current = showMilitary;
  const showCablesRef = useRef(showCables);
  showCablesRef.current = showCables;
  const reportsRef = useRef(cyberReports);
  reportsRef.current = cyberReports;
  const updateCyber = useRef<ReturnType<typeof addCyberLayer> | null>(null);
  const format = useFormat();
  const formatRef = useRef(format);
  formatRef.current = format;

  useEffect(() => {
    if (!containerRef.current) return;
    const map = new maplibregl.Map({
      container: containerRef.current,
      style: BASEMAP_STYLE,
      center: [15, 20],
      zoom: 2.1,
      pitch: 7,
      bearing: -6,
      maxPitch: 70,
      minZoom: 1.5,
    });
    mapRef.current = map;
    map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");

    map.on("load", () => {
      addTerrainAndWater(map);
      map.addControl(new maplibregl.GlobeControl(), "top-right");
      map.addControl(new maplibregl.TerrainControl({ source: TERRAIN_DEM_SOURCE, exaggeration: 1.4 }), "top-right");

      // MapLibre gathers `attribution` from every source into one control, so
      // hanging the project's own credits on its own data source puts them
      // beside the basemap's rather than needing a control of their own.
      map.addSource(NODES_SOURCE, {
        type: "geojson",
        data: nodesToGeoJSON(nodes),
        attribution: DATA_ATTRIBUTION,
      });
      map.addSource(SELECTED_SOURCE, { type: "geojson", data: selectedToGeoJSON(nodes, null, null, []) });
      map.addSource(ROUTE_SOURCE, { type: "geojson", data: routeToGeoJSON(nodes, null) });
      map.addSource(HAZARDS_SOURCE, { type: "geojson", data: hazardsToGeoJSON(monitorRef.current.hazards) });

      // Fire-season clusters overlap heavily, so at world zoom their footprints stack into one solid red mass — below zoom 5 the marker rings carry the layer instead.
      const footprintFill: maplibregl.FillLayerSpecification["paint"] = {
        "fill-color": hazardColorByKind,
        "fill-opacity": ["interpolate", ["linear"], ["zoom"], 5, 0, 7, 0.18],
      };
      const footprintOutline: maplibregl.LineLayerSpecification["paint"] = {
        "line-color": hazardColorByKind,
        "line-width": 1.5,
        "line-opacity": ["interpolate", ["linear"], ["zoom"], 5, 0, 7, 0.8],
      };

      for (const [fillId, outlineId, kindFilter] of [
        [HAZARDS_FILL_LAYER, HAZARDS_OUTLINE_LAYER, NOT_WILDFIRE],
        [FIRES_FILL_LAYER, FIRES_OUTLINE_LAYER, IS_WILDFIRE],
      ] as const) {
        const filter = withHiddenKinds(["all", isPolygon, kindFilter], hiddenHazardKindsRef.current);
        map.addLayer({ id: fillId, type: "fill", source: HAZARDS_SOURCE, filter, paint: { ...footprintFill } });
        map.addLayer({ id: outlineId, type: "line", source: HAZARDS_SOURCE, filter, paint: { ...footprintOutline } });
      }

      map.addSource(NOTICE_AREAS, { type: "geojson", data: noticeAreas(monitorRef.current.operations) });
      map.addLayer({
        id: NOTICE_AREAS, source: NOTICE_AREAS, type: "fill",
        paint: { "fill-color": ["match", ["get", "status"], "closed", "#ef4444", "reopened", "#22c55e", "#f59e0b"], "fill-opacity": 0.38 },
      });
      map.addLayer({
        id: ROUTE_CASING_LAYER,
        type: "line",
        source: ROUTE_SOURCE,
        paint: { "line-color": "#0f172a", "line-width": 6, "line-opacity": 0.6 },
        layout: { "line-cap": "round", "line-join": "round" },
      });

      map.addLayer({
        id: ROUTE_LAYER,
        type: "line",
        source: ROUTE_SOURCE,
        paint: {
          "line-color": ["match", ["get", "mode"], "sea", MODE_COLORS.sea, "air", MODE_COLORS.air, "rail", MODE_COLORS.rail, "truck", MODE_COLORS.truck, "#ffffff"],
          "line-width": 3.5,
          "line-dasharray": ["match", ["get", "mode"], "air", ["literal", [2, 2]], "rail", ["literal", [4, 2]], "truck", ["literal", [1, 2]], ["literal", [1, 0]]],
        },
        layout: { "line-cap": "round", "line-join": "round" },
      });

      const nodeFilter = showMilitaryRef.current ? undefined : NOT_MILITARY;

      map.addLayer({
        id: NODES_LAYER,
        type: "circle",
        source: NODES_SOURCE,
        filter: nodeFilter,
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 2.5, 4, 4.5, 8, 7],
          "circle-color": [
            "match",
            ["get", "kind"],
            "capital",
            KIND_COLORS.capital,
            "city",
            KIND_COLORS.city,
            "seaport",
            KIND_COLORS.seaport,
            "airport",
            KIND_COLORS.airport,
            "railhub",
            KIND_COLORS.railhub,
            "military",
            KIND_COLORS.military,
            "#e2e8f0",
          ],
          // Military installations outnumber every other kind roughly ten to one, so at world zoom they bury the trunk network they attach to.
          // A zoom expression has to be the outermost one — an interpolate nested inside a `case` is rejected and takes the whole layer with it.
          "circle-opacity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            2.5,
            ["case", ["==", ["get", "kind"], "military"], 0, 1],
            4,
            1,
          ],
          "circle-stroke-color": "#0f172a",
          "circle-stroke-width": 1.2,
          "circle-stroke-opacity": [
            "interpolate",
            ["linear"],
            ["zoom"],
            2.5,
            ["case", ["==", ["get", "kind"], "military"], 0, 1],
            4,
            1,
          ],
        },
      });

      map.addLayer({
        id: NODES_LABEL_LAYER,
        type: "symbol",
        source: NODES_SOURCE,
        filter: nodeFilter,
        minzoom: 3,
        layout: {
          "text-field": ["get", "name"],
          "text-size": 11,
          "text-offset": [0, 1.1],
          "text-anchor": "top",
          "text-font": ["Noto Sans Regular"],
        },
        paint: {
          "text-color": "#f1f5f9",
          "text-halo-color": "#0f172a",
          "text-halo-width": 1.2,
        },
      });

      map.addLayer({
        id: SELECTED_LAYER,
        type: "circle",
        source: SELECTED_SOURCE,
        paint: {
          "circle-radius": ["match", ["get", "role"], "waypoint", 7, 9],
          "circle-color": ["match", ["get", "role"], "origin", "#4ade80", "destination", "#f87171", "waypoint", "#a78bfa", "#ffffff"],
          "circle-stroke-color": "#0f172a",
          "circle-stroke-width": 2,
        },
      });

      // Above the node dots: a hazard marker that sat underneath thousands of installations would never be seen.
      for (const [pointId, kindFilter] of [
        [HAZARDS_POINT_LAYER, NOT_WILDFIRE],
        [FIRES_POINT_LAYER, IS_WILDFIRE],
      ] as const) {
        map.addLayer({
          id: pointId,
          type: "circle",
          source: HAZARDS_SOURCE,
          filter: withHiddenKinds(["all", isPoint, kindFilter], hiddenHazardKindsRef.current),
          paint: {
            // Fire-season regions hold hundreds of clusters within a few degrees: at world zoom the markers have to stay small and faint or they merge into one opaque blot.
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 1.5, 1.5, 4, 4, 6, 6.5],
            // Hollow, so a hazard reads differently from the solid red dot of a military installation.
            "circle-color": "rgba(0, 0, 0, 0)",
            "circle-stroke-color": hazardColorByKind,
            "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 1.5, 0.8, 4, 2],
            // Fades out as the true footprint below becomes big enough to read on its own.
            "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 1.5, 0.35, 4, 0.95, 7, 0],
          },
        });
      }

      map.on("mouseenter", NODES_LAYER, () => {
        map.getCanvas().style.cursor = "pointer";
      });
      map.on("mouseleave", NODES_LAYER, () => {
        map.getCanvas().style.cursor = "";
      });
      map.on("click", NODES_LAYER, (e: MapLayerMouseEvent) => {
        if (monitorRef.current.inspect) return;
        if (map.queryRenderedFeatures(e.point, { layers: [CYBER_LAYER] }).length) return;
        const feature = e.features?.[0];
        const id = feature?.properties?.id;
        if (typeof id === "string") onSelectNodeRef.current(id);
      });
      map.on("click", (e) => {
        const { inspect, onInspect } = monitorRef.current;
        if (inspect) {
          const { lng: lon, lat } = e.lngLat.wrap();
          onInspect({ lon, lat, name: `${lat.toFixed(3)}, ${lon.toFixed(3)}` });
          return;
        }
        if (map.queryRenderedFeatures(e.point, { layers: [NODES_LAYER, CYBER_LAYER] }).length) return;
        const hit = map.queryRenderedFeatures(e.point, { layers: [NOTICE_AREAS, HAZARDS_POINT_LAYER, HAZARDS_FILL_LAYER, FIRES_POINT_LAYER, FIRES_FILL_LAYER] })[0];
        if (hit) onInspect({ lon: Number(hit.properties.lon), lat: Number(hit.properties.lat), name: String(hit.properties.label), incidentId: String(hit.properties.id) });
      });

      // A bare red blob says nothing about what the hazard is, so name it on hover.
      const hazardPopup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 8 });
      for (const layer of [HAZARDS_POINT_LAYER, HAZARDS_FILL_LAYER, FIRES_POINT_LAYER, FIRES_FILL_LAYER, CABLES_HIT_LAYER, LANDINGS_LAYER]) {
        map.on("mousemove", layer, (e: MapLayerMouseEvent) => {
          const label = e.features?.[0]?.properties?.label;
          if (typeof label !== "string") return;
          hazardPopup.setLngLat(e.lngLat).setText(formatRef.current.text(label)).addTo(map);
        });
        map.on("mouseleave", layer, () => {
          hazardPopup.remove();
        });
      }

      updateCyber.current = addCyberLayer(map);
      updateCyber.current(reportsRef.current);
      loadedRef.current = true;
      void setCablesVisible(map, () => mapRef.current === map && showCablesRef.current);
      if (window.matchMedia("(max-width: 760px)").matches) {
        containerRef.current?.querySelector<HTMLElement>(".maplibregl-compact-show .maplibregl-ctrl-attrib-button")?.click();
      }
    });

    // Steep pitch at world-scale zoom leaves most of the flat map plane
    // pointing off-screen (a near-empty "horizon" view), so tilt increases
    // with zoom instead of staying fixed: flat and readable zoomed out,
    // isometric-feeling once you're looking at a region/city. A user's own
    // manual tilt (right-drag / two-finger drag) is left alone afterward.
    let manualPitch = false;
    map.on("pitchstart", (e) => {
      if (e.originalEvent) manualPitch = true;
    });
    map.on("zoom", () => {
      if (manualPitch) return;
      const targetPitch = Math.min(55, Math.max(0, map.getZoom() * 9 - 12));
      map.setPitch(targetPitch);
    });

    return () => {
      loadedRef.current = false;
      updateCyber.current = null;
      map.remove();
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    map.getSource<maplibregl.GeoJSONSource>(HAZARDS_SOURCE)?.setData(hazardsToGeoJSON(hazards));
  }, [hazards]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !place) return;
    const where: [number, number] = [place.lon, place.lat];
    const marker = new maplibregl.Marker({ color: "#38bdf8" }).setLngLat(where).addTo(map);
    map.easeTo({ center: where, zoom: Math.max(5, map.getZoom()), duration: 500 });
    return () => { marker.remove(); };
  }, [place]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (loadedRef.current) map.getSource<maplibregl.GeoJSONSource>(NOTICE_AREAS)?.setData(noticeAreas(operations));
    const markers = operations.flatMap((event) => {
      const point = event.point;
      if (!point) return [];
      const marker = new maplibregl.Marker({ color: event.status === "closed" ? "#ef4444" : event.status === "reopened" ? "#22c55e" : "#f59e0b" })
        .setLngLat([point.lon, point.lat]).addTo(map);
      const el = marker.getElement();
      el.title = `${event.label}: ${event.status}`;
      el.onclick = (e) => {
        e.stopPropagation();
        monitorRef.current.onInspect({ ...point, name: event.label, incidentId: event.id });
      };
      return [marker];
    });
    return () => markers.forEach((marker) => marker.remove());
  }, [operations]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    const source = map.getSource(SELECTED_SOURCE) as maplibregl.GeoJSONSource | undefined;
    source?.setData(selectedToGeoJSON(nodes, originId, destinationId, waypointIds));
  }, [nodes, originId, destinationId, waypointIds]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    const source = map.getSource(ROUTE_SOURCE) as maplibregl.GeoJSONSource | undefined;
    source?.setData(routeToGeoJSON(nodes, route));
  }, [nodes, route]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    for (const [layer, base] of HAZARD_LAYER_FILTERS) {
      map.setFilter(layer, withHiddenKinds(base, hiddenHazardKinds));
    }
  }, [hiddenHazardKinds]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    for (const layer of NODE_LAYERS) {
      map.setFilter(layer, showMilitary ? null : NOT_MILITARY);
    }
  }, [showMilitary]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !loadedRef.current) return;
    void setCablesVisible(map, () => mapRef.current === map && showCablesRef.current);
  }, [showCables]);

  useEffect(() => {
    updateCyber.current?.(cyberReports);
  }, [cyberReports]);

  return <div ref={containerRef} className="map-view" />;
}
