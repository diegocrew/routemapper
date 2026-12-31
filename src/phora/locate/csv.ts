/** Reads the lane table of a site comparison, exported from a spreadsheet in any of the usual regional formats. */
import type { Lane } from "./locate";

/** "1 234,5", "1.234,5", "1,234.5" and "1234.5" alike. Null when it is not a plain number. */
export function parseDecimal(text: string): number | null {
  let digits = text.trim().replace(/[\s\u00a0\u202f']/g, "");
  if (digits.includes(",") && digits.includes(".")) {
    const decimal = digits.lastIndexOf(",") > digits.lastIndexOf(".") ? "," : ".";
    digits = digits.replaceAll(decimal === "," ? "." : ",", "");
  }
  digits = digits.replace(",", ".");
  const value = Number(digits);
  return Number.isFinite(value) && /^-?\d+(\.\d+)?$/.test(digits) ? value : null;
}

export function parseCsv(text: string): string[][] {
  const source = text.replace(/^\ufeff/, "");
  const firstLine = source.split(/\r?\n/, 1)[0];
  // A comma may be a decimal sign, so it is only the separator when nothing better is there.
  const separator = firstLine.includes(";") ? ";" : firstLine.includes("\t") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const endRow = () => {
    row.push(cell.trim());
    if (row.some((value) => value !== "")) rows.push(row);
    row = [];
    cell = "";
  };
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char !== '"') cell += char;
      else if (source[i + 1] === '"') cell += source[i++];
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === separator) {
      row.push(cell.trim());
      cell = "";
    } else if (char === "\n") endRow();
    else if (char !== "\r") cell += char;
  }
  endRow();
  return rows;
}

export type CsvProblem =
  | { code: "columns"; detail: string }
  | { code: "units"; detail: string }
  | { code: "number"; line: number; detail: string }
  | { code: "duplicate"; line: number; detail: string };

export const LANE_TEMPLATE = "site;zone;km;hours;toll\nA;Region 1;100;2;0\nB;Region 1;112;2,25;0\n";

/** An empty toll, distance or time is kept as unknown. Any problem rejects the file: half an import is worse than none. */
export function readLanes(text: string): { lanes: Lane[]; problems: CsvProblem[] } {
  const [header = [], ...rows] = parseCsv(text);
  const names = header.map((name) => name.toLowerCase());
  if (names.some((name) => /\bmi(les?)?\b|\bmin(utes)?\b/.test(name))) {
    return { lanes: [], problems: [{ code: "units", detail: header.join(", ") }] };
  }
  const column = (name: string) => names.findIndex((n) => n.split(/[\s([]/)[0] === name);
  const at = { site: column("site"), zone: column("zone"), km: column("km"), hours: column("hours"), toll: column("toll"), unit: column("unit") };
  const absent = (["site", "zone", "km", "hours", "toll"] as const).filter((name) => at[name] < 0);
  if (absent.length > 0) return { lanes: [], problems: [{ code: "columns", detail: absent.join(", ") }] };

  const problems: CsvProblem[] = [];
  const seen = new Set<string>();
  const lanes = rows.map((row, i): Lane => {
    const line = i + 2;
    const number = (name: "km" | "hours" | "toll") => {
      const cell = row[at[name]] ?? "";
      if (cell === "") return null;
      const value = parseDecimal(cell);
      if (value === null || value < 0) problems.push({ code: "number", line, detail: `${name}: ${cell}` });
      return value;
    };
    const [site, zone] = [row[at.site] ?? "", row[at.zone] ?? ""];
    const key = JSON.stringify([site, zone]);
    if (!site || !zone) problems.push({ code: "columns", detail: `site, zone (${line})` });
    else if (seen.has(key)) problems.push({ code: "duplicate", line, detail: `${site} – ${zone}` });
    seen.add(key);
    const unit = at.unit < 0 ? "" : (row[at.unit] ?? "").toLowerCase();
    if (unit && unit !== "km") problems.push({ code: "units", detail: `${unit} (${line})` });
    return { site, zone, km: number("km"), hours: number("hours"), toll: number("toll") };
  });
  return problems.length > 0 ? { lanes: [], problems } : { lanes, problems };
}
