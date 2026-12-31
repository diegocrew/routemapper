/**
 * EASA Conflict Zone Information Bulletins — the EU's list of airspace that
 * airlines are advised to avoid. Keyless; scraped from EASA's listing page.
 *
 * This does not generate airspace. Restricted airspace lives hand-curated in
 * src/data/airspace.json, because the bulletins are prose ("above FL260",
 * "Baluchistan and Khyber Pakhtunkhwa provinces") and a closure's detour cost
 * is a judgement. What this automates is noticing when that file has drifted:
 * a bulletin issued that no zone models, or a zone still citing a bulletin
 * EASA has withdrawn. That drift is reported in feedStatus.json as a check.
 */
import { fetchText } from "../lib/http.mjs";

const PAGE = "https://www.easa.europa.eu/en/domains/air-operations/czibs";

/** "CZIB-2026-04-R3" and "CZIB-2017-01R21" → "CZIB-2026-04", "CZIB-2017-01": revisions don't change what is covered. */
export const czibBase = (id) => String(id).toUpperCase().match(/CZIB-\d{4}-\d{2}/)?.[0] ?? null;

/** Every bulletin on the page, with its title and whether it is still active. */
export function parseCzibPage(html) {
  const cells = html
    .replace(/\s+/g, " ")
    .replace(/<[^>]+>/g, "|")
    .split("|")
    .map((c) => c.trim())
    .filter(Boolean);
  const bulletins = new Map();
  for (let i = 1; i < cells.length - 1; i++) {
    const number = /^(?:CZIB-)?(\d{4}-\d{2})(?:[- ]?R\d+)?$/i.exec(cells[i]);
    const base = number && `CZIB-${number[1]}`;
    if (!base || bulletins.has(base)) continue;
    const status = cells[i + 1] === "Status:" ? cells[i + 2] : cells[i + 1];
    if (status !== "Active" && status !== "Withdrawn") continue;
    bulletins.set(base, { id: base, title: cells[i - 1], active: status === "Active" });
  }
  return [...bulletins.values()];
}

/**
 * Compares the active bulletins against the `czib` ids cited in airspace.json.
 * Returns a check record for feedStatus.json; throws if the page can't be read.
 */
export async function checkCzibCoverage(airspaceZones, now = new Date().toISOString()) {
  const bulletins = parseCzibPage(await fetchText(PAGE));
  const active = bulletins.filter((b) => b.active);
  // EASA has had active bulletins continuously since 2016; none means the page changed shape.
  if (active.length === 0) throw new Error("No active CZIBs parsed from EASA's page; its layout may have changed.");

  const modelled = new Set(airspaceZones.flatMap((z) => (z.czib ? [czibBase(z.czib)] : [])));
  const activeIds = new Set(active.map((b) => b.id));
  const unmodelled = active.filter((b) => !modelled.has(b.id)).map((b) => `${b.id} (${b.title})`);
  const withdrawn = airspaceZones.filter((z) => z.czib && !activeIds.has(czibBase(z.czib))).map((z) => `${z.id} cites ${z.czib}`);

  const problems = [
    ...(unmodelled.length ? [`not modelled: ${unmodelled.join(", ")}`] : []),
    ...(withdrawn.length ? [`no longer active: ${withdrawn.join(", ")}`] : []),
  ];
  return {
    id: "czib",
    label: "EASA conflict-zone bulletins vs airspace.json",
    status: problems.length ? "drift" : "ok",
    checkedAt: now,
    detail: problems.length ? problems.join("; ") : `${active.length} active bulletins, all modelled`,
  };
}
