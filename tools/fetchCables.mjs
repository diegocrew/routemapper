/**
 * Builds src/data/submarineCables.json, the optional undersea-cable map layer,
 * from TeleGeography's Submarine Cable Map: every cable, its drawn route, and
 * every landing point it connects.
 *
 * A static snapshot, refreshed by hand about once a year; no workflow runs it.
 * Display only: nothing here touches routing.
 *
 * Usage: npm run fetch:cables
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { fetchJson } from "./lib/http.mjs";

const API = "https://www.submarinecablemap.com/api/v3";
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), "../src/data/submarineCables.json");
/** Landing lists come one request per cable; few enough at a time not to lean on the site. */
const CONCURRENCY = 6;

const round = (value) => Number(value.toFixed(3));
const roundPoint = ([lon, lat]) => [round(lon), round(lat)];

const [list, routes, points] = await Promise.all([
  fetchJson(`${API}/cable/all.json`),
  fetchJson(`${API}/cable/cable-geo.json`),
  fetchJson(`${API}/landing-point/landing-point-geo.json`),
]);

const landingPoints = points.features
  .map((f) => ({ id: f.properties.id, name: f.properties.name, at: roundPoint(f.geometry.coordinates) }))
  .sort((a, b) => a.id.localeCompare(b.id));
const pointIndex = new Map(landingPoints.map((p, i) => [p.id, i]));

const details = new Map();
const queue = [...list];
await Promise.all(
  Array.from({ length: CONCURRENCY }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      details.set(next.id, await fetchJson(`${API}/cable/${next.id}.json`));
    }
  }),
);

const unplaced = new Set();
const cables = list.map(({ id, name }) => {
  const features = routes.features.filter((f) => f.properties.id === id);
  const detail = details.get(id);
  const landings = detail.landing_points.map((p) => {
    if (!pointIndex.has(p.id)) unplaced.add(p.id);
    return pointIndex.get(p.id);
  });
  return {
    name,
    color: features[0]?.properties.color ?? "#939597",
    length: detail.length ?? null,
    ready: detail.rfs ?? null,
    /** Indexes into `landingPoints`. */
    landings: landings.filter((i) => i !== undefined),
    paths: features.flatMap((f) => f.geometry.coordinates.map((line) => line.map(roundPoint))),
  };
});

// A yearly snapshot is worth keeping whole: anything missing stops the write rather than shrinking the map.
// The exception is a planned cable the site lists before drawing it.
const unrouted = list.filter((_, i) => cables[i].paths.length === 0);
const missing = unrouted.filter(({ id }) => !details.get(id).is_planned);
if (missing.length > 0) throw new Error(`no route for: ${missing.map((c) => c.name).join(", ")}`);
if (unrouted.length > 0) console.log(`Planned, not drawn yet: ${unrouted.map((c) => c.name).join(", ")}`);
if (unplaced.size > 0) throw new Error(`no position for landing points: ${[...unplaced].join(", ")}`);
if (cables.length < 500 || landingPoints.length < 1000) {
  throw new Error(`only ${cables.length} cables and ${landingPoints.length} landing points; keeping the committed file`);
}

const lines = (items) => items.map((item) => JSON.stringify(item)).join(",\n");
fs.writeFileSync(
  OUT,
  `{"source":"TeleGeography, submarinecablemap.com","retrieved":"${new Date().toISOString().slice(0, 10)}",` +
    `"landingPoints":[\n${lines(landingPoints.map(({ name, at }) => ({ name, at })))}\n],` +
    `"cables":[\n${lines(cables)}\n]}\n`,
  "utf8",
);
console.log(`${cables.length} cables, ${landingPoints.length} landing points.`);
