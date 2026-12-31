import cities from "all-the-cities";
import { readFileSync, writeFileSync } from "node:fs";

const read = (name) => JSON.parse(readFileSync(new URL(`../src/data/${name}.json`, import.meta.url), "utf8"));
const write = (name, data) => writeFileSync(new URL(`../public/${name}.json`, import.meta.url), JSON.stringify(data));

// GeoNames is only downloaded when searching for a town, never on the routing path.
write("towns", cities.toSorted((a, b) => b.population - a.population).map(({ name, country, adminCode, loc }) =>
  [`${name}, ${adminCode ? `${adminCode}, ` : ""}${country}`, ...loc.coordinates]));

write("monitor", {
  hazards: [...read("hazardZones"), ...read("conflictZones")],
  feeds: read("feedStatus"),
  conditions: read("zoneConditions"),
  ports: read("portActivity"),
  borders: read("borderStatus"),
});
