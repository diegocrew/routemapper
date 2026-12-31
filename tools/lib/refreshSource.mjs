const MAX_AGE_MS = 24 * 3600 * 1000;

/** Last-known zones, kept for at most a day after they were last confirmed and never past their own end. */
function retain(zones, lastSuccessAt, nowMs) {
  return zones.flatMap((zone) => {
    const observedMs = Date.parse(lastSuccessAt ?? zone.detectedAt ?? "");
    const expiryMs = Math.min(observedMs + MAX_AGE_MS, zone.activeUntil ? Date.parse(zone.activeUntil) : Infinity);
    if (!Number.isFinite(expiryMs) || expiryMs <= nowMs) return [];
    // Once the limit cuts a window short, its end is about the data and no longer a forecast.
    const { endsByForecast, ...rest } = zone;
    const cut = !(expiryMs === Date.parse(zone.activeUntil ?? ""));
    return [{ ...rest, activeUntil: new Date(expiryMs).toISOString(), ...(endsByForecast && !cut ? { endsByForecast } : {}) }];
  }).filter(hasValidWindow);
}

/**
 * Whether a zone's window contains any time at all. A forecast that starts after
 * the retention limit would otherwise end before it begins, and the engine's
 * overlap test still admits that and charges for it. Removed here rather than
 * left to validate:data, which would hold back the entire refresh for one zone.
 */
function hasValidWindow(zone) {
  const until = Date.parse(zone.activeUntil);
  if (!Number.isFinite(until)) return false;
  return zone.activeFrom === undefined || Date.parse(zone.activeFrom) < until;
}

// Kept so a dead source says *why* in feedStatus.json and the UI. Without it
// NGA's maintenance outage and FIRMS's retired satellite looked identical
// from the outside: a bare "unavailable", or worse, nothing at all.
const describe = (message) => String(message).replace(/\s+/g, " ").trim().slice(0, 240) || "unknown error";

/**
 * Runs one source and decides what survives of its previous zones.
 *
 * `fetchZones` returns its zones, or `{ zones, failures }` when it can lose
 * one item without losing the rest. Each failure names the id `prefix` of the
 * zones it could not refresh: those are retained like a failed source's, and
 * the source reports "partial". The retention limit holds over repeated partial
 * runs because the first one already wrote it into each zone's `activeUntil`.
 */
export async function refreshSource({ id, label, prefix, fetchZones, previousZones, previousStatus, now }) {
  const nowMs = Date.parse(now);
  const owned = previousZones.filter((zone) => zone.id.startsWith(prefix));
  const lastSuccessAt = previousStatus?.lastSuccessAt ?? null;
  try {
    const result = await fetchZones();
    const { zones, failures = [], received, advisories } = Array.isArray(result) ? { zones: result } : result ?? {};
    if (!Array.isArray(zones)) throw new Error("Expected a zone array");
    const expiresAt = new Date(nowMs + MAX_AGE_MS).toISOString();
    const fresh = zones.map((zone) => ({
      ...zone, activeUntil: zone.hazardKind === "navwarning" && Date.parse(zone.activeUntil) > Date.parse(expiresAt)
        ? expiresAt : zone.activeUntil ?? expiresAt,
    })).filter((zone) => hasValidWindow(zone) && (zone.hazardKind !== "navwarning" || Date.parse(zone.activeUntil) > nowMs));
    if (fresh.length < zones.length) console.warn(`${label}: dropped ${zones.length - fresh.length} zones with an impossible time window`);
    const refreshed = new Set(zones.map((z) => z.id));
    const kept = retain(owned.filter((zone) => !refreshed.has(zone.id) && failures.some((f) => zone.id.startsWith(f.prefix))), lastSuccessAt, nowMs);
    return {
      zones: [...fresh, ...kept],
      status: {
        id, label, status: failures.length ? "partial" : "ok", lastSuccessAt: now, expiresAt, retainedZones: kept.length,
        ...(received !== undefined ? { received, mapped: fresh.length } : {}),
        ...(advisories?.length ? { advisories } : {}),
        ...(failures.length ? { error: describe(failures.map((f) => f.error).join("; ")) } : {}),
      },
    };
  } catch (error) {
    const zones = retain(owned, lastSuccessAt, nowMs);
    const expiresAt = zones.length ? zones.map((zone) => zone.activeUntil).sort()[0] : null;
    return {
      zones,
      status: {
        id, label, status: zones.length ? "stale" : "unavailable", lastSuccessAt, expiresAt, retainedZones: zones.length,
        error: describe(error?.message ?? error),
      },
    };
  }
}
