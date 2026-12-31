import { fetchJson } from "../lib/http.mjs";
import { earthquakeZones, USGS_FEED } from "../lib/earthquakes.mjs";

export async function fetchEarthquakeZones() {
  return earthquakeZones(await fetchJson(USGS_FEED));
}
