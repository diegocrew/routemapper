import type { Zone } from "../../src/engine/types";
export const USGS_FEED: string;
export function earthquakeZones(geojson: unknown): Zone[];
export function emscFeed(now: number): string;
export function emscZones(data: unknown): Zone[];
export function mergeQuakes(zones: Zone[]): Zone[];
