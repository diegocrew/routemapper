/**
 * Greedy single-pass point clustering, shared by the feeds that arrive as a
 * scatter of coordinates rather than as named events — wildfire hotspots and
 * conflict incidents both need thousands of points collapsed into a handful of
 * zones before anything can be tagged against them.
 */
import { haversineKm, nearLon, wrapLon } from "./sphere.mjs";

const KM_PER_DEG_LAT = 111.32;

/**
 * A point joins the nearest cluster within `linkKm` of its centroid, else
 * starts a new one. Candidate clusters come from a coarse lon/lat grid keyed on
 * the link distance, so a global feed of hundreds of thousands of points stays
 * linear instead of comparing every point against every cluster found so far.
 *
 * The cells are a fixed number of degrees, but a degree of longitude shrinks
 * toward the poles, so the search widens with latitude: at 60 degrees the link
 * distance spans twice as many columns as at the equator. It also looks across
 * the date line.
 * Good enough for turning a smear into a handful of zones — not a real spatial
 * index, and the result depends on input order.
 */
export function clusterPoints(points, linkKm) {
  const cellDeg = linkKm / KM_PER_DEG_LAT;
  const clusters = [];
  const grid = new Map();
  const keyOf = (x, y) => `${x}|${y}`;
  /** Columns either side of a point that can hold anything within the link distance. */
  const reachAt = (lat) => {
    const poleward = Math.min(Math.abs(lat) + cellDeg, 90);
    const spanDeg = Math.min(180, cellDeg / Math.max(Math.cos((poleward * Math.PI) / 180), 1e-6));
    return Math.ceil(spanDeg / cellDeg);
  };

  for (const point of points) {
    const cx = Math.floor(point.lon / cellDeg);
    const cy = Math.floor(point.lat / cellDeg);
    let best = null;
    let bestKm = Infinity;
    const reach = reachAt(point.lat);
    const columns = [cx];
    // Near the date line, the neighbours on its far side are filed a full turn away.
    if (point.lon + (reach + 1) * cellDeg > 180) columns.push(Math.floor((point.lon - 360) / cellDeg));
    if (point.lon - (reach + 1) * cellDeg < -180) columns.push(Math.floor((point.lon + 360) / cellDeg));
    for (const column of columns) {
      for (let dx = -reach; dx <= reach; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (const cluster of grid.get(keyOf(column + dx, cy + dy)) ?? []) {
            const km = haversineKm(point, cluster.centroid);
            if (km <= linkKm && km < bestKm) {
              best = cluster;
              bestKm = km;
            }
          }
        }
      }
    }
    if (best) {
      best.points.push(point);
      const n = best.points.length;
      best.centroid = {
        lat: best.centroid.lat + (point.lat - best.centroid.lat) / n,
        lon: wrapLon(best.centroid.lon + (nearLon(point.lon, best.centroid.lon) - best.centroid.lon) / n),
      };
    } else {
      const cluster = { centroid: { lat: point.lat, lon: point.lon }, points: [point] };
      clusters.push(cluster);
      const key = keyOf(cx, cy);
      const bucket = grid.get(key);
      if (bucket) bucket.push(cluster);
      else grid.set(key, [cluster]);
    }
  }
  return clusters;
}

/** How far the furthest point in a cluster sits from its centroid. */
export const clusterSpreadKm = (cluster) =>
  Math.max(0, ...cluster.points.map((p) => haversineKm(p, cluster.centroid)));
