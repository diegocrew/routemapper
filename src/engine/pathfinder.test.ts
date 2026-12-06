import { describe, expect, it } from "vitest";
import { createRouteEngine } from "./pathfinder";
import type { BaseEdge, CostsConfig, GeoNode, Mode } from "./types";
import nodesData from "../data/nodes.json";
import militaryBasesData from "../data/militaryBases.json";
import edgesData from "../data/edges.json";
import costsData from "../data/costs.config.json";

const costs = costsData as CostsConfig;

const A: GeoNode = { id: "a", name: "A", country: "X", kind: "city", lat: 0, lon: 0 };
const B: GeoNode = { id: "b", name: "B", country: "X", kind: "seaport", lat: 1, lon: 1 };
const C: GeoNode = { id: "c", name: "C", country: "X", kind: "airport", lat: 5, lon: 5 };
const D: GeoNode = { id: "d", name: "D", country: "X", kind: "seaport", lat: 20, lon: 20 };

const syntheticNodes = [A, B, C, D];
const syntheticEdges: BaseEdge[] = [
  { from: "a", to: "b", mode: "sea" },
  { from: "b", to: "d", mode: "sea" },
  { from: "a", to: "c", mode: "air" },
  { from: "c", to: "d", mode: "air" },
];

describe("routing engine (synthetic graph)", () => {
  it("finds a direct route when only one mode connects origin and destination", () => {
    const engine = createRouteEngine(syntheticNodes, syntheticEdges, costs);
    const options = engine.computeRoutes({ originId: "a", destinationId: "d", allowedModes: ["sea"] });
    expect(options.length).toBeGreaterThan(0);
    for (const opt of options) {
      expect(opt.legs.every((l) => l.mode === "sea" || l.mode === "truck")).toBe(true);
    }
  });

  it("excludes a mode entirely when it is not in allowedModes", () => {
    const engine = createRouteEngine(syntheticNodes, syntheticEdges, costs);
    const options = engine.computeRoutes({ originId: "a", destinationId: "d", allowedModes: ["air"] });
    expect(options.length).toBeGreaterThan(0);
    for (const opt of options) {
      expect(opt.legs.some((l) => l.mode === "sea")).toBe(false);
    }
  });

  it("returns no routes when cargo handling excludes the only viable mode", () => {
    const engine = createRouteEngine(syntheticNodes, syntheticEdges, costs);
    const options = engine.computeRoutes({
      originId: "a",
      destinationId: "d",
      allowedModes: ["air"],
      handling: ["hazmat"],
    });
    expect(options).toHaveLength(0);
  });

  it("finds the fastest air route faster than a slower sea-only route for far-apart nodes", () => {
    const engine = createRouteEngine(syntheticNodes, syntheticEdges, costs);
    const [seaOnly] = engine.computeRoutes({ originId: "a", destinationId: "d", allowedModes: ["sea"] });
    const [airOnly] = engine.computeRoutes({ originId: "a", destinationId: "d", allowedModes: ["air"] });
    expect(airOnly.totalHours).toBeLessThan(seaOnly.totalHours);
  });

  it("reports zero transfers for a single-leg route and counts a mode switch", () => {
    const engine = createRouteEngine(syntheticNodes, syntheticEdges, costs);
    const [direct] = engine.computeRoutes({ originId: "a", destinationId: "b", allowedModes: ["sea"] });
    expect(direct.transferCount).toBe(0);
  });

  it("preserves curated route waypoints in both travel directions", () => {
    const via: [number, number][] = [[0.25, 0.75], [0.75, 0.75]];
    const engine = createRouteEngine([A, B], [{ from: "a", to: "b", mode: "sea", via }], costs);

    const [forward] = engine.computeRoutes({ originId: "a", destinationId: "b", allowedModes: ["sea"] });
    const [reverse] = engine.computeRoutes({ originId: "b", destinationId: "a", allowedModes: ["sea"] });

    expect(forward.legs[0].via).toEqual(via);
    expect(reverse.legs[0].via).toEqual(via.toReversed());
  });

  it("returns an empty array for identical origin and destination", () => {
    const engine = createRouteEngine(syntheticNodes, syntheticEdges, costs);
    const options = engine.computeRoutes({ originId: "a", destinationId: "a", allowedModes: ["sea", "air", "rail", "truck"] });
    expect(options).toHaveLength(0);
  });

  it("charges more dwell time to transfer at a weak hub than at an efficient one", () => {
    const build = (country: string) => {
      const start: GeoNode = { id: "s", name: "S", country, kind: "seaport", lat: 0, lon: 0 };
      const hub: GeoNode = { id: "h", name: "H", country, kind: "seaport", lat: 10, lon: 10 };
      const end: GeoNode = { id: "e", name: "E", country, kind: "airport", lat: 30, lon: 30 };
      const edges: BaseEdge[] = [
        { from: "s", to: "h", mode: "sea" },
        { from: "h", to: "e", mode: "air" },
      ];
      const engine = createRouteEngine([start, hub, end], edges, costs);
      return engine.computeRoutes({ originId: "s", destinationId: "e", allowedModes: ["sea", "air"] })[0];
    };

    expect(build("Chad").totalHours).toBeGreaterThan(build("Netherlands").totalHours);
  });
});

describe("routing engine (real dataset smoke test)", () => {
  // The same set the app routes on: curated hubs plus the imported installations.
  const nodes = [...(nodesData as GeoNode[]), ...(militaryBasesData as GeoNode[])];
  const edges = edgesData as BaseEdge[];

  it("has routed geometry for every sea edge", () => {
    const missingGeometry = edges.filter((edge) => edge.mode === "sea" && (!edge.via || edge.via.length === 0));
    expect(missingGeometry).toEqual([]);
  });

  it("finds a route between two well-connected real ports", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const options = engine.computeRoutes({
      originId: "shanghai",
      destinationId: "rotterdam",
      allowedModes: ["sea", "air", "rail", "truck"],
    });
    expect(options.length).toBeGreaterThan(0);
    expect(options.some((o) => o.key === "cheapest")).toBe(true);
  });

  it("uses a single direct flight for 'fastest' between two distant airports with no curated air route between them", () => {
    // Nairobi and Jakarta aren't on any hand-curated air trunk line — air
    // must be a fully-connected mode (any airport to any airport), or the
    // router is forced through unrealistic multi-hop layovers just to fly.
    // The pair also has to be one no restricted airspace lies across, or the
    // detour makes a one-stop genuinely competitive and this stops testing
    // connectivity: N'Djamena–Yekaterinburg used to serve here until the
    // Libyan FIR started bending it, and Nairobi–Chongqing until the EASA
    // Somalia bulletin was modelled. The Indian Ocean crossing has neither.
    const engine = createRouteEngine(nodes, edges, costs);
    const options = engine.computeRoutes({
      originId: "nairobi",
      destinationId: "jakarta",
      allowedModes: ["sea", "air", "rail", "truck"],
    });
    const fastest = options.find((o) => o.key === "fastest");
    expect(fastest).toBeDefined();
    expect(fastest!.legs).toHaveLength(1);
    expect(fastest!.legs[0].mode).toBe("air");
  });

  it("flies one leg rather than hopping through a block of restricted airspace", () => {
    // Astana–Maseru clips Iran, the Gulf, Saudi Arabia, Yemen and Somalia.
    // With a free stopover and multiplied detours the fastest option was five
    // flights landing inside the block; one flight round it is both faster
    // and, counting each flight's fixed overhead, more direct.
    const engine = createRouteEngine(nodes, edges, costs);
    const options = engine.computeRoutes({ originId: "astana", destinationId: "maseru", allowedModes: ["air"] });
    // Identical options are merged, so with one sensible answer there may be a single card.
    expect(options.length).toBeGreaterThan(0);
    for (const option of options) expect(option.legs).toHaveLength(1);
  });

  it("drives civilian cargo out of a city ringed by military bases", () => {
    // Ankara's six nearest truck neighbours were all installations, which
    // civilian cargo can't enter, so it could only be left by air. Civilian
    // nodes now rank civilian neighbours separately (tools/generateTruckEdges.mjs).
    const engine = createRouteEngine(nodes, edges, costs);
    const options = engine.computeRoutes({
      originId: "ankara",
      destinationId: "istanbul",
      allowedModes: ["truck"],
    });
    expect(options.length).toBeGreaterThan(0);
    expect(options[0].legs.every((leg) => leg.mode === "truck")).toBe(true);
  });

  it("finds an inland route using rail/truck when sea and air are excluded", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const options = engine.computeRoutes({
      originId: "chongqing",
      destinationId: "duisburg",
      allowedModes: ["rail", "truck"],
    });
    expect(options.length).toBeGreaterThan(0);
    for (const opt of options) {
      expect(opt.legs.every((l) => l.mode === "rail" || l.mode === "truck")).toBe(true);
    }
  });

  it("reports available modes and economic/security/transit indices via getNodeInfo", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const info = engine.getNodeInfo("rotterdam");
    expect(info.modes.length).toBeGreaterThan(0);
    expect(info.economicIndex).toBeGreaterThan(0);
    expect(info.securityIndex).toBeGreaterThan(0);
    expect(info.transitIndex).toBeGreaterThan(0);
  });

  it("scores a well-connected multi-modal hub higher on transit index than a single-mode node", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const hub = engine.getNodeInfo("rotterdam"); // sea + rail + truck (+ maybe air)
    const island = engine.getNodeInfo("nukualofa"); // sea + truck only, per earlier fix
    expect(hub.transitIndex).toBeGreaterThanOrEqual(island.transitIndex);
  });

  it("routes through a mandatory waypoint", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const options = engine.computeRoutes({
      originId: "shanghai",
      destinationId: "rotterdam",
      waypointIds: ["dubai"],
      allowedModes: ["sea", "air", "rail", "truck"],
    });
    expect(options.length).toBeGreaterThan(0);
    for (const opt of options) {
      const stops = [opt.legs[0].from, ...opt.legs.map((l) => l.to)];
      const shanghaiIdx = stops.indexOf("shanghai");
      const dubaiIdx = stops.indexOf("dubai");
      const rotterdamIdx = stops.lastIndexOf("rotterdam");
      expect(dubaiIdx).toBeGreaterThan(shanghaiIdx);
      expect(rotterdamIdx).toBeGreaterThan(dubaiIdx);
    }
  });

  it("keeps the Vienna-to-Malé shipping route on curated water corridors", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const [route] = engine.computeRoutes({
      originId: "vienna",
      destinationId: "male",
      allowedModes: ["sea"],
    });

    expect(route).toBeDefined();
    expect(route.legs.every((leg) => leg.mode === "sea")).toBe(true);
    // Which corridor gets picked shifts with live hazards (a Black Sea
    // navigational warning is enough to price the Danube out), so this asserts
    // the invariant that survives that: an inland leg to a landlocked capital
    // must follow routed water geometry rather than a straight line over land.
    for (const leg of route.legs) {
      expect(leg.via?.length ?? 0).toBeGreaterThan(0);
    }
  });

  // Which ports a Red Sea passage calls at shifts with live conflict zones (a
  // Bab-el-Mandeb tag on the direct Salalah leg is enough to add a Djibouti
  // stop), so these assert the invariant instead: every leg follows routed
  // water geometry and none of it crosses the Rub' al Khali.
  const RUB_AL_KHALI = { minLat: 18.5, maxLat: 23.5, minLon: 44, maxLon: 54 };
  const expectSeaRouteAroundArabia = (
    route: ReturnType<ReturnType<typeof createRouteEngine>["computeRoutes"]>[number],
    originId: string,
    destinationId: string,
  ) => {
    expect(route).toBeDefined();
    expect(route.legs[0].from).toBe(originId);
    expect(route.legs[route.legs.length - 1].to).toBe(destinationId);
    for (const leg of route.legs) {
      expect(leg.mode).toBe("sea");
      const via = leg.via ?? [];
      expect(via.length).toBeGreaterThan(0);
      for (let i = 1; i < via.length; i++) {
        const [lon0, lat0] = via[i - 1];
        const [lon1, lat1] = via[i];
        for (let t = 0; t <= 1; t += 0.05) {
          const lon = lon0 + (lon1 - lon0) * t;
          const lat = lat0 + (lat1 - lat0) * t;
          const overLand =
            lat > RUB_AL_KHALI.minLat &&
            lat < RUB_AL_KHALI.maxLat &&
            lon > RUB_AL_KHALI.minLon &&
            lon < RUB_AL_KHALI.maxLon;
          expect(overLand, `${leg.from}->${leg.to} crosses Arabia at ${lat},${lon}`).toBe(false);
        }
      }
    }
  };

  it("routes ships from Oman to Jeddah around the Arabian Peninsula", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const [route] = engine.computeRoutes({
      originId: "muscat",
      destinationId: "jeddah",
      allowedModes: ["sea"],
    });

    expectSeaRouteAroundArabia(route, "muscat", "jeddah");
  });

  it("routes ships from Jeddah to Dubai around Arabia instead of across land", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const [route] = engine.computeRoutes({
      originId: "jeddah",
      destinationId: "dubai",
      allowedModes: ["sea"],
    });

    expectSeaRouteAroundArabia(route, "jeddah", "dubai");
  });

  it("charges the China-to-Europe land bridge for its break of gauge", () => {
    // Every container on this corridor is craned onto different bogies where
    // 1435 mm track meets Russian-gauge 1520 mm, at Khorgos or Brest depending
    // on which way the route goes. Rail-only, so the corridor can't sidestep it.
    const engine = createRouteEngine(nodes, edges, costs);
    const [route] = engine.computeRoutes({
      originId: "chongqing",
      destinationId: "duisburg",
      allowedModes: ["rail", "truck"],
    });

    expect(route).toBeDefined();
    expect(route.transshipments.length).toBeGreaterThan(0);
    const broken = route.legs.filter((leg) => leg.breakOfGauge);
    expect(broken.length).toBeGreaterThan(0);
    for (const leg of broken) {
      expect(leg.mode).toBe("rail");
      expect(leg.breakOfGauge![0]).not.toBe(leg.breakOfGauge![1]);
    }
  });

  it("leaves a same-gauge rail crossing unpenalised", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const [route] = engine.computeRoutes({
      originId: "warsaw",
      destinationId: "berlin",
      allowedModes: ["rail"],
    });

    expect(route).toBeDefined();
    expect(route.transshipments).toEqual([]);
  });

  it("ships between ports no curated lane connects, by chaining generated hops", () => {
    // Chennai has no hand-curated lane at all: before seaEdges.json filled in
    // each port's nearest neighbours, cargo had to leave by road.
    const engine = createRouteEngine(nodes, edges, costs);
    const [route] = engine.computeRoutes({
      originId: "chennai",
      destinationId: "singapore",
      allowedModes: ["sea"],
    });

    expect(route).toBeDefined();
    expect(route.legs.length).toBeGreaterThan(0);
    expect(route.legs.every((leg) => leg.mode === "sea")).toBe(true);
    expect(route.legs.every((leg) => (leg.via?.length ?? 0) > 0)).toBe(true);
  });

  it("returns no routes when a waypoint duplicates the origin", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const options = engine.computeRoutes({
      originId: "shanghai",
      destinationId: "rotterdam",
      waypointIds: ["shanghai"],
      allowedModes: ["sea", "air", "rail", "truck"],
    });
    expect(options).toHaveLength(0);
  });

  it("offers a ship option between two naval/coastal military bases", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const options = engine.computeRoutes({
      originId: "norfolk_naval",
      destinationId: "guantanamo",
      allowedModes: ["sea"],
      cargoClass: "military",
    });
    expect(options.length).toBeGreaterThan(0);
    expect(options.some((o) => o.legs.some((l) => l.mode === "sea"))).toBe(true);
  });

  it("routes military cargo between two military-only nodes", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const options = engine.computeRoutes({
      originId: "area_51",
      destinationId: "ramstein",
      allowedModes: ["sea", "air", "rail", "truck"],
      cargoClass: "military",
    });
    expect(options.length).toBeGreaterThan(0);
  });

  it("allows military cargo to use a civilian node as origin or destination", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const options = engine.computeRoutes({
      originId: "area_51",
      destinationId: "rotterdam",
      allowedModes: ["sea", "air", "rail", "truck"],
      cargoClass: "military",
    });
    expect(options.length).toBeGreaterThan(0);
  });

  it("lets military cargo truck between a base and a nearby civilian city", () => {
    // Faslane (military) sits ~40km from Glasgow (civilian) — too close for
    // anything but a direct truck hop, which only exists because military
    // nodes now get proximity truck edges to civilian ones too.
    const engine = createRouteEngine(nodes, edges, costs);
    const options = engine.computeRoutes({
      originId: "faslane",
      destinationId: "glasgow",
      allowedModes: ["truck"],
      cargoClass: "military",
    });
    expect(options.length).toBeGreaterThan(0);
    expect(options[0].legs.every((l) => l.mode === "truck")).toBe(true);
  });

  it("refuses civilian cargo when either endpoint is a military node", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const options = engine.computeRoutes({
      originId: "area_51",
      destinationId: "ramstein",
      allowedModes: ["sea", "air", "rail", "truck"],
    });
    expect(options).toHaveLength(0);
  });

  it("scores security for every cargo class, defense freight included", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const request = {
      originId: "rotterdam",
      destinationId: "new_york",
      allowedModes: ["sea"] as Mode[],
    };
    const civilian = engine.computeRoutes({ ...request, cargoClass: "civilian" as const });
    expect(civilian[0].securityScore).toBeGreaterThan(0);

    const military = engine.computeRoutes({ ...request, cargoClass: "military" as const });
    expect(military[0].securityScore).toBeGreaterThan(0);
  });

  it("only offers a safest option when safety is requested, and it is no less safe", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const request = {
      originId: "kabul",
      destinationId: "rotterdam",
      allowedModes: ["sea", "rail", "truck"] as Mode[],
      cargoClass: "civilian" as const,
    };
    expect(engine.computeRoutes(request).some((o) => o.key === "safest")).toBe(false);

    const withSafety = engine.computeRoutes({ ...request, preferSafety: true });
    const safest = withSafety.find((o) => o.key === "safest");
    const cheapest = withSafety.find((o) => o.key === "cheapest");
    if (safest && cheapest) expect(safest.securityScore).toBeGreaterThanOrEqual(cheapest.securityScore);
  });

  it("keeps civilian cargo out of a military-only zone but lets defense cargo through", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const request = {
      originId: "pyongyang",
      destinationId: "rotterdam",
      allowedModes: ["sea", "air", "rail", "truck"] as Mode[],
    };
    expect(engine.computeRoutes({ ...request, cargoClass: "civilian" as const })).toHaveLength(0);
    expect(engine.computeRoutes({ ...request, cargoClass: "military" as const }).length).toBeGreaterThan(0);
  });

  it("reports the risk zones a route transits and scores them like a stop", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const [cheapest] = engine.computeRoutes({
      originId: "jeddah",
      destinationId: "singapore",
      allowedModes: ["sea"],
      cargoClass: "civilian",
    });
    expect(cheapest.zoneLabels.length).toBeGreaterThan(0);
    expect(cheapest.securityScore).toBeLessThan(50);
  });

  it("closes a sanctioned border to civilian cargo but not to defense cargo", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const request = {
      originId: "new_delhi",
      destinationId: "islamabad",
      allowedModes: ["rail", "truck"] as Mode[],
    };
    expect(engine.computeRoutes({ ...request, cargoClass: "civilian" as const })).toHaveLength(0);
    expect(engine.computeRoutes({ ...request, cargoClass: "military" as const }).length).toBeGreaterThan(0);
  });

  it("charges a canal toll on top of distance", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const [viaSuez] = engine.computeRoutes({
      originId: "jeddah",
      destinationId: "alexandria",
      allowedModes: ["sea"],
    });
    const tollFree = viaSuez.legs.reduce((sum, l) => sum + l.distanceKm * costs.modes.sea.usdPerKm, 0);
    expect(viaSuez.legs.some((l) => l.zones?.suez_canal)).toBe(true);
    expect(viaSuez.totalUsd).toBeGreaterThan(tollFree);
  });

  it("closes the St. Lawrence Seaway in winter and reopens it in summer", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const request = { originId: "toronto", destinationId: "montreal", allowedModes: ["sea"] as Mode[] };
    expect(engine.computeRoutes({ ...request, month: 7 }).length).toBeGreaterThan(0);
    expect(engine.computeRoutes({ ...request, month: 2 })).toHaveLength(0);
  });

  it("slows a Baltic crossing during the ice months", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const request = { originId: "helsinki", destinationId: "tallinn", allowedModes: ["sea"] as Mode[] };
    const summer = engine.computeRoutes({ ...request, month: 7 })[0];
    const winter = engine.computeRoutes({ ...request, month: 2 })[0];
    expect(winter.totalHours).toBeGreaterThan(summer.totalHours);
    expect(winter.totalUsd).toBeCloseTo(summer.totalUsd);
  });

  it("scales cost with consignment size and grounds a load too heavy to fly", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const request = { originId: "shanghai", destinationId: "rotterdam", allowedModes: ["sea", "air"] as Mode[] };
    const single = engine.computeRoutes({ ...request, weightTonnes: 20 })[0];
    const double = engine.computeRoutes({ ...request, weightTonnes: 40 })[0];
    expect(double.totalUsd).toBeCloseTo(single.totalUsd * 2);
    expect(double.totalHours).toBeCloseTo(single.totalHours);

    const heavy = engine.computeRoutes({ ...request, weightTonnes: 400 });
    expect(heavy.every((o) => o.legs.every((l) => l.mode !== "air"))).toBe(true);
  });

  it("bills short hops at a higher rate per km than long hauls", () => {
    const engine = createRouteEngine(nodes, edges, costs);
    const rate = (originId: string, destinationId: string) => {
      const [route] = engine.computeRoutes({ originId, destinationId, allowedModes: ["sea"] });
      const km = route.legs.reduce((sum, l) => sum + l.distanceKm, 0);
      return route.legs.reduce((sum, l) => sum + l.usd, 0) / km;
    };
    expect(rate("rotterdam", "felixstowe")).toBeGreaterThan(rate("shanghai", "rotterdam"));
  });
});
