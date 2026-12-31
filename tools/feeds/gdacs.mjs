import { fetchJson } from "../lib/http.mjs";
import { disasterZones, GDACS_FEED } from "../lib/disasters.mjs";
export { TYPES } from "../lib/disasters.mjs";

export async function fetchGdacsZones() {
  return disasterZones(await fetchJson(GDACS_FEED));
}
