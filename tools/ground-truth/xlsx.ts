import { inflateRawSync } from "node:zlib";

export type XlsxCell = { ref: string; column: string; row: number; display: string };
export type XlsxSheet = { name: string; rows: Map<number, Map<string, XlsxCell>> };

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

function readZipEntries(buffer: Buffer): Map<string, Buffer> {
  let eocd = -1;
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65_557); i--) {
    if (buffer.readUInt32LE(i) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("xlsx: end-of-central-directory record not found");
  const entryCount = buffer.readUInt16LE(eocd + 10);
  let offset = buffer.readUInt32LE(eocd + 16);
  const entries = new Map<string, Buffer>();
  for (let n = 0; n < entryCount; n++) {
    if (buffer.readUInt32LE(offset) !== CENTRAL_SIGNATURE) {
      throw new Error(`xlsx: bad central directory signature at ${offset}`);
    }
    const method = buffer.readUInt16LE(offset + 10);
    const compressedSize = buffer.readUInt32LE(offset + 20);
    const nameLength = buffer.readUInt16LE(offset + 28);
    const extraLength = buffer.readUInt16LE(offset + 30);
    const commentLength = buffer.readUInt16LE(offset + 32);
    const localOffset = buffer.readUInt32LE(offset + 42);
    const name = buffer.toString("utf8", offset + 46, offset + 46 + nameLength);
    if (buffer.readUInt32LE(localOffset) !== LOCAL_SIGNATURE) {
      throw new Error(`xlsx: bad local header signature for ${name}`);
    }
    const localNameLength = buffer.readUInt16LE(localOffset + 26);
    const localExtraLength = buffer.readUInt16LE(localOffset + 28);
    const dataStart = localOffset + 30 + localNameLength + localExtraLength;
    const raw = buffer.subarray(dataStart, dataStart + compressedSize);
    if (method === 0) entries.set(name, Buffer.from(raw));
    else if (method === 8) entries.set(name, inflateRawSync(raw));
    else throw new Error(`xlsx: unsupported compression method ${method} for ${name}`);
    offset += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

function decodeXml(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (_m, entity: string) => {
    if (entity === "amp") return "&";
    if (entity === "lt") return "<";
    if (entity === "gt") return ">";
    if (entity === "quot") return '"';
    if (entity === "apos") return "'";
    if (entity.startsWith("#x")) return String.fromCodePoint(Number.parseInt(entity.slice(2), 16));
    return String.fromCodePoint(Number.parseInt(entity.slice(1), 10));
  });
}

function textRuns(xml: string): string {
  const withoutPhonetic = xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  let out = "";
  for (const m of withoutPhonetic.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t(?:\s[^>]*)?\/>/g)) {
    out += decodeXml(m[1] ?? "");
  }
  return out;
}

function attr(tag: string, name: string): string | undefined {
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m?.[1];
}

function renderNumber(raw: string, numFmtId: number, ref: string): string {
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`xlsx: non-numeric value "${raw}" in ${ref}`);
  switch (numFmtId) {
    case 0:
      return String(Number(value.toPrecision(15)));
    case 1:
      return value.toFixed(0);
    case 2:
      return value.toFixed(2);
    case 49:
      return raw;
    default:
      throw new Error(
        `xlsx: number format ${numFmtId} in ${ref} has no display renderer. Root-cause fix: add an explicit renderer for this Excel built-in format instead of guessing the displayed text.`,
      );
  }
}

export function readXlsx(buffer: Buffer): XlsxSheet[] {
  const entries = readZipEntries(buffer);
  const read = (name: string): string => {
    const entry = entries.get(name);
    if (!entry) throw new Error(`xlsx: missing part ${name}`);
    return entry.toString("utf8");
  };

  const sharedStrings: string[] = [];
  if (entries.has("xl/sharedStrings.xml")) {
    for (const m of read("xl/sharedStrings.xml").matchAll(/<si>([\s\S]*?)<\/si>/g)) {
      sharedStrings.push(textRuns(m[1] ?? ""));
    }
  }

  const styles = read("xl/styles.xml");
  if (/<numFmts\b[\s\S]*?<numFmt\b/.test(styles)) {
    throw new Error("xlsx: custom number formats are present; add explicit renderers first.");
  }
  const cellXfsBlock = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1] ?? "";
  const xfNumFmt = [...cellXfsBlock.matchAll(/<xf\b[^>]*>/g)].map((m) =>
    Number(attr(m[0], "numFmtId") ?? "0"),
  );

  const workbook = read("xl/workbook.xml");
  const rels = read("xl/_rels/workbook.xml.rels");
  const relTargets = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = attr(m[0], "Id");
    const target = attr(m[0], "Target");
    if (id && target) relTargets.set(id, target);
  }

  const sheets: XlsxSheet[] = [];
  for (const m of workbook.matchAll(/<sheet\b[^>]*>/g)) {
    const name = decodeXml(attr(m[0], "name") ?? "");
    const rid = attr(m[0], "r:id");
    const target = rid ? relTargets.get(rid) : undefined;
    if (!target) throw new Error(`xlsx: sheet "${name}" has no relationship target`);
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`;
    const xml = read(path);
    const rows = new Map<number, Map<string, XlsxCell>>();
    for (const c of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const tag = `<c${c[1] ?? ""}>`;
      const body = c[2] ?? "";
      const ref = attr(tag, "r");
      if (!ref) continue;
      const parts = /^([A-Z]+)(\d+)$/.exec(ref);
      if (!parts?.[1] || !parts[2]) throw new Error(`xlsx: bad cell ref ${ref}`);
      const type = attr(tag, "t");
      const style = Number(attr(tag, "s") ?? "0");
      const v = /<v>([\s\S]*?)<\/v>/.exec(body)?.[1];
      let display = "";
      if (type === "s") {
        const index = Number(v);
        const s = sharedStrings[index];
        if (s === undefined) throw new Error(`xlsx: shared string ${index} missing for ${ref}`);
        display = s;
      } else if (type === "inlineStr") {
        display = textRuns(body);
      } else if (type === "str" || type === "e") {
        display = decodeXml(v ?? "");
      } else if (type === "b") {
        display = v === "1" ? "TRUE" : "FALSE";
      } else if (v !== undefined) {
        const numFmtId = xfNumFmt[style];
        if (numFmtId === undefined) throw new Error(`xlsx: style ${style} missing for ${ref}`);
        display = renderNumber(v, numFmtId, ref);
      }
      const rowNumber = Number(parts[2]);
      let row = rows.get(rowNumber);
      if (!row) {
        row = new Map();
        rows.set(rowNumber, row);
      }
      row.set(parts[1], { ref, column: parts[1], row: rowNumber, display });
    }
    sheets.push({ name, rows });
  }
  return sheets;
}

export function cellText(sheet: XlsxSheet, column: string, row: number): string {
  return sheet.rows.get(row)?.get(column)?.display ?? "";
}

export function columnLetters(sheet: XlsxSheet, row: number): string[] {
  const r = sheet.rows.get(row);
  if (!r) return [];
  return [...r.keys()].sort((a, b) => columnIndex(a) - columnIndex(b));
}

export function columnIndex(letters: string): number {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}
