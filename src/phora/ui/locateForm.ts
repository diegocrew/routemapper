import { CURRENCIES, type Currency } from "../cost/money";
import type { Lane, RequirementStatus, SiteProject } from "../locate/locate";

/** The form as typed, so an unfinished number survives a reload. */
export interface LocateForm {
  id: "current";
  currency: Currency;
  lanes: Lane[];
  rents: Record<string, string>;
  counts: Record<string, string>;
  /** Null until the default checklist is edited. */
  requirements: string | null;
  statuses: Record<string, RequirementStatus>;
  perKm: string;
  perHour: string;
  tollsInRate: boolean;
  countsAre: SiteProject["countsAre"];
  dropsPerTour: string;
  lanesAre: SiteProject["lanesAre"];
  spread: string;
  tieShare: string;
  maxLaneHours: string;
}

export const EMPTY_LOCATE: LocateForm = {
  id: "current", currency: "EUR", lanes: [], rents: {}, counts: {}, requirements: null, statuses: {}, perKm: "", perHour: "",
  tollsInRate: false, countsAre: "round-trips", dropsPerTour: "10", lanesAre: "round-trip", spread: "10", tieShare: "3", maxLaneHours: "",
};

export const statusKey = (site: string, requirement: string) => JSON.stringify([site, requirement]);

// Version 1 used translated default labels as keys. Never discard a failed check.
const oldDefaults = [
  ["Loading gates", "Nakladacie brány", "Nakládací vrata", "Bramy załadunkowe"],
  ["Truck access day and night", "Prístup kamiónov vo dne aj v noci", "Přístup kamionů ve dne i v noci", "Dostęp ciężarówek w dzień i w nocy"],
  ["Zoning", "Územný plán", "Územní plán", "Plan zagospodarowania"],
];

export function restoreProject(form: LocateForm): LocateForm {
  const record = (value: unknown) => value !== null && typeof value === "object" && !Array.isArray(value);
  const bad = () => { throw new Error("damaged site comparison"); };
  for (const [key, initial] of Object.entries(EMPTY_LOCATE)) {
    const value = form[key as keyof LocateForm];
    if (initial !== null && typeof value !== typeof initial) bad();
  }
  if (form.id !== "current" || !Array.isArray(form.lanes) || !CURRENCIES.includes(form.currency)
    || !["round-trips", "drops"].includes(form.countsAre) || !["one-way", "round-trip"].includes(form.lanesAre)
    || !(form.requirements === null || typeof form.requirements === "string")) bad();
  for (const map of [form.rents, form.counts]) {
    if (!record(map) || Object.values(map).some((value) => typeof value !== "string")) bad();
  }
  const seen = new Set<string>();
  for (const lane of form.lanes) {
    if (typeof lane?.site !== "string" || !lane.site.trim() || typeof lane.zone !== "string" || !lane.zone.trim()) bad();
    const key = JSON.stringify([lane.site, lane.zone]);
    if (seen.has(key) || [lane.km, lane.hours, lane.toll].some((n) => n !== null && !(Number.isFinite(n) && n >= 0))) bad();
    seen.add(key);
  }
  if (!record(form.statuses)) bad();
  const statuses: LocateForm["statuses"] = {};
  const priority = ["unverified", "pass", "fail"];
  for (const [key, status] of Object.entries(form.statuses)) {
    const pair: unknown = JSON.parse(key);
    if (!Array.isArray(pair) || pair.length !== 2 || !pair.every((s) => typeof s === "string") || !priority.includes(status)) {
      throw new Error("damaged site requirement");
    }
    const [site, name] = pair;
    const label = form.requirements === null ? oldDefaults.find((labels) => labels.includes(name))?.[0] ?? name : name;
    const id = statusKey(site, label);
    if (priority.indexOf(status) > priority.indexOf(statuses[id])) statuses[id] = status;
  }
  return { ...form, statuses };
}
