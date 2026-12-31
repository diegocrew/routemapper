import type { GeoNode } from "./types";

const EARTH_RADIUS_KM = 6371;

export function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(h));
}

export function nodeDistanceKm(a: GeoNode, b: GeoNode): number {
  return haversineKm(a, b);
}

type Point = Pick<GeoNode, "lon" | "lat">;

/** Distance to the finite great-circle arc, including routes crossing the date line. */
export function arcDistanceKm(p: Point, a: Point, b: Point) {
  const rad = Math.PI / 180;
  const bearing = (to: Point) => {
    const delta = (to.lon - a.lon) * rad;
    const lat = to.lat * rad;
    return Math.atan2(Math.sin(delta) * Math.cos(lat),
      Math.cos(a.lat * rad) * Math.sin(lat) - Math.sin(a.lat * rad) * Math.cos(lat) * Math.cos(delta));
  };
  const angle = haversineKm(a, p) / EARTH_RADIUS_KM;
  const turn = bearing(p) - bearing(b);
  const along = Math.atan2(Math.sin(angle) * Math.cos(turn), Math.cos(angle)) * EARTH_RADIUS_KM;
  if (along <= 0 || along >= haversineKm(a, b)) return Math.min(angle * EARTH_RADIUS_KM, haversineKm(b, p));
  return Math.abs(Math.asin(Math.sin(angle) * Math.sin(turn))) * EARTH_RADIUS_KM;
}
