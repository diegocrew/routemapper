/** Reads the cells of a downloaded Excel file. Only what the EU's bulletins need: text, shared text and numbers. */
import { inflateRawSync } from "node:zlib";

/** Generous for a one-page table; stops a corrupt or hostile file from filling memory. */
const MAX_ENTRY_BYTES = 20_000_000;

export function unzip(bytes) {
  const buffer = Buffer.from(bytes);
  let end = buffer.length - 22;
  while (end >= 0 && buffer.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error("not a zip file");
  const files = new Map();
  let at = buffer.readUInt32LE(end + 16);
  for (let i = 0; i < buffer.readUInt16LE(end + 10); i++) {
    if (buffer.readUInt32LE(at) !== 0x02014b50) throw new Error("damaged zip directory");
    const [method, size] = [buffer.readUInt16LE(at + 10), buffer.readUInt32LE(at + 20)];
    const [nameLength, extra, comment] = [28, 30, 32].map((o) => buffer.readUInt16LE(at + o));
    const local = buffer.readUInt32LE(at + 42);
    const start = local + 30 + buffer.readUInt16LE(local + 26) + buffer.readUInt16LE(local + 28);
    const data = buffer.subarray(start, start + size);
    files.set(buffer.toString("utf8", at + 46, at + 46 + nameLength), () =>
      (method === 0 ? data : inflateRawSync(data, { maxOutputLength: MAX_ENTRY_BYTES })).toString("utf8"));
    at += 46 + nameLength + extra + comment;
  }
  return files;
}

const text = (xml) =>
  [...xml.matchAll(/<t\b[^>]*>([^<]*)<\/t>/g)].map((m) => m[1]).join("")
    .replaceAll("&lt;", "<").replaceAll("&gt;", ">").replaceAll("&quot;", '"').replaceAll("&amp;", "&");

/** Rows of `{ A: "Austria", C: 1893 }`, for the sheet at this position in the file. */
export function readSheet(buffer, number = 1) {
  const files = unzip(buffer);
  const sheet = files.get(`xl/worksheets/sheet${number}.xml`)?.();
  if (!sheet) throw new Error(`no sheet ${number} in the workbook`);
  const shared = [...(files.get("xl/sharedStrings.xml")?.() ?? "").matchAll(/<si>(.*?)<\/si>/gs)].map((m) => text(m[1]));
  return [...sheet.matchAll(/<row\b[^>]*?(?:\/>|>(.*?)<\/row>)/gs)].map(([, row = ""]) =>
    Object.fromEntries(
      [...row.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>(.*?)<\/c>)/gs)].flatMap(([, column, attributes, body = ""]) => {
        const value = /<v>([^<]*)<\/v>/.exec(body)?.[1];
        if (/t="inlineStr"/.test(attributes)) return [[column, text(body)]];
        if (value === undefined) return [];
        return [[column, /t="s"/.test(attributes) ? shared[Number(value)] : /t="str"/.test(attributes) ? value : Number(value)]];
      }),
    ));
}
