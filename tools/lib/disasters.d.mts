import type { Zone } from "../../src/engine/types";
import type { haversineKm } from "../../src/engine/geo";
export const GDACS_FEED: string;
export function disasterZones(geojson: unknown): Zone[];
export function dropDuplicateCyclones(zones: Zone[], distanceKm: typeof haversineKm): Zone[];
