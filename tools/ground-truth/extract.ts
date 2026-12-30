import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { type XlsxSheet, cellText, columnIndex, columnLetters, readXlsx } from "./xlsx";

export const ROOT = path.resolve(__dirname, "..", "..");
export const GROUND_TRUTH_DIR = path.join(ROOT, "docs", "cpsc-ground-truth");
export const EXTRACTED_DIR = path.join(GROUND_TRUTH_DIR, "extracted");
export const GENERATED_DIR = path.join(ROOT, "src", "domain", "ground-truth", "generated");

export const SOURCE_FILES = {
  csvTemplate: "eFilingBulkUploadTemplateExcel_v3.xlsx",
  citationCodes: "2025-12-18_eFiling-Citation-and-Testing-Exception-Codes.xlsx",
  apiSpec: "eFiling-API-Specifications_V4.pdf",
  csvGuide: "User-Guide-for-CSV-Upload_V3.pdf",
  citationGuidance: "20260928eFilingCitationTestingExclusionDisclaimGuidance.pdf",
  htsListPdf: "CPSC-Guidance-and-HTS-List-for-Filing-of-Electronic-Certificates-09142026.pdf",
} as const;

export const PDF_SOURCES = [
  "eFiling-API-Specifications_V4.pdf",
  "User-Guide-for-CSV-Upload_V3.pdf",
  "20260928eFilingCitationTestingExclusionDisclaimGuidance.pdf",
  "eFiling-Citation-Testing-Exclusion-Disclaim-Guidance-v3.pdf",
  "CPSC-Guidance-and-HTS-List-for-Filing-of-Electronic-Certificates-09142026.pdf",
] as const;

export function sha256(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

export function normalizeLineEndings(text: string): string {
  return text.replace(/\r\n?/g, "\n");
}

export function textSha256(buffer: Buffer): string {
  return sha256(Buffer.from(normalizeLineEndings(buffer.toString("utf8")), "utf8"));
}

function readSource(file: string): Buffer {
  const full = path.join(GROUND_TRUTH_DIR, file);
  if (!fs.existsSync(full)) {
    throw new Error(
      `MISSING GROUND TRUTH: docs/cpsc-ground-truth/${file}. STOP: restore the file.`,
    );
  }
  return fs.readFileSync(full);
}

function sheetByName(sheets: XlsxSheet[], name: string): XlsxSheet {
  const sheet = sheets.find((s) => s.name.trim() === name);
  if (!sheet) throw new Error(`Ground truth sheet "${name}" not found`);
  return sheet;
}

function expectHeaders(sheet: XlsxSheet, expected: readonly string[]): void {
  const actual = columnLetters(sheet, 1).map((c) => cellText(sheet, c, 1));
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new Error(
      `Ground truth sheet "${sheet.name}" header drift: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`,
    );
  }
}

const isX = (v: string): boolean => v.trim().toUpperCase() === "X";

export type CsvTemplateTruth = {
  source: string;
  sha256: string;
  headers: string[];
  lab1Block: string[];
  lab2Block: string[];
};

export function extractCsvTemplate(): CsvTemplateTruth {
  const buffer = readSource(SOURCE_FILES.csvTemplate);
  const [sheet] = readXlsx(buffer);
  if (!sheet) throw new Error("CSV template workbook has no sheets");
  const letters = columnLetters(sheet, 1);
  letters.forEach((letter, i) => {
    if (columnIndex(letter) !== i + 1) {
      throw new Error(`CSV template header row has a gap before column ${letter}`);
    }
  });
  const headers = letters.map((l) => cellText(sheet, l, 1));
  return {
    source: SOURCE_FILES.csvTemplate,
    sha256: sha256(buffer),
    headers,
    lab1Block: headers.filter((h) => h.startsWith("Lab 1 ")),
    lab2Block: headers.filter((h) => h.startsWith("Lab 2 ")),
  };
}

export type CitationCodeTruth = {
  code: string;
  regulation: string;
  cpc: boolean;
  gcc: boolean;
  notes: string;
  sourceRow: number;
};

export type NoCertificateTruth = {
  code: string;
  description: string;
  notes: string;
  sourceRow: number;
};

export type TestingExclusionTruth = {
  applicableCitation: string;
  code: string;
  regulation: string;
  productCategory: string;
  cpc: boolean;
  gcc: boolean;
  notes: string;
  sourceRow: number;
};

export type CitationCodesTruth = {
  source: string;
  sha256: string;
  citationCodes: CitationCodeTruth[];
  noCertificateRequired: NoCertificateTruth[];
  testingExclusions: TestingExclusionTruth[];
};

export function extractCitationCodes(): CitationCodesTruth {
  const buffer = readSource(SOURCE_FILES.citationCodes);
  const sheets = readXlsx(buffer);
  const codes = sheetByName(sheets, "Citation Codes");
  expectHeaders(codes, ["Citation Code", "Regulation", "CPC", "GCC", "Notes"]);
  const maxRow = Math.max(...codes.rows.keys());

  const citationCodes: CitationCodeTruth[] = [];
  let row = 2;
  for (; row <= maxRow; row++) {
    const code = cellText(codes, "A", row).trim();
    if (code === "") break;
    citationCodes.push({
      code,
      regulation: cellText(codes, "B", row).trim(),
      cpc: isX(cellText(codes, "C", row)),
      gcc: isX(cellText(codes, "D", row)),
      notes: cellText(codes, "E", row).trim(),
      sourceRow: row,
    });
  }

  const noCertificateRequired: NoCertificateTruth[] = [];
  const markerRow = [...codes.rows.keys()]
    .sort((a, b) => a - b)
    .find((r) => cellText(codes, "A", r).trim() === "No Certificate Required");
  if (markerRow === undefined) throw new Error('Citation sheet lacks "No Certificate Required"');
  for (let r = markerRow + 1; r <= maxRow; r++) {
    const code = cellText(codes, "A", r).trim();
    if (code === "") break;
    noCertificateRequired.push({
      code,
      description: cellText(codes, "B", r).trim(),
      notes: cellText(codes, "E", r).trim(),
      sourceRow: r,
    });
  }

  const exclusions = sheetByName(sheets, "Testing Exclusions");
  expectHeaders(exclusions, [
    "Applicable Citation",
    "Exemption Code",
    "Regulation",
    "Product Category",
    "CPC",
    "GCC",
    "Notes",
  ]);
  const testingExclusions: TestingExclusionTruth[] = [];
  const exclusionMax = Math.max(...exclusions.rows.keys());
  for (let r = 2; r <= exclusionMax; r++) {
    const code = cellText(exclusions, "B", r).trim();
    if (code === "") break;
    testingExclusions.push({
      applicableCitation: cellText(exclusions, "A", r).trim(),
      code,
      regulation: cellText(exclusions, "C", r).trim(),
      productCategory: cellText(exclusions, "D", r).trim(),
      cpc: isX(cellText(exclusions, "E", r)),
      gcc: isX(cellText(exclusions, "F", r)),
      notes: cellText(exclusions, "G", r).trim(),
      sourceRow: r,
    });
  }

  return {
    source: SOURCE_FILES.citationCodes,
    sha256: sha256(buffer),
    citationCodes,
    noCertificateRequired,
    testingExclusions,
  };
}

export type SourceManifest = {
  files: { file: string; sha256: string; bytes: number }[];
  extractedText: { file: string; fromPdf: string; pdfSha256: string; textSha256: string }[];
};

export function buildSourceManifest(): SourceManifest {
  const files = fs
    .readdirSync(GROUND_TRUTH_DIR, { withFileTypes: true })
    .filter((e) => e.isFile() && e.name !== "README.md")
    .map((e) => e.name)
    .sort()
    .map((file) => {
      const buffer = readSource(file);
      return { file, sha256: sha256(buffer), bytes: buffer.length };
    });
  const extractedText = PDF_SOURCES.map((pdf) => {
    const txt = `${pdf.replace(/\.pdf$/, "")}.txt`;
    const txtPath = path.join(EXTRACTED_DIR, txt);
    if (!fs.existsSync(txtPath)) {
      throw new Error(`Missing extracted text ${txt}; run npm run ground-truth:pdf`);
    }
    return {
      file: `extracted/${txt}`,
      fromPdf: pdf,
      pdfSha256: sha256(readSource(pdf)),
      textSha256: textSha256(fs.readFileSync(txtPath)),
    };
  });
  return { files, extractedText };
}

export function buildAllGenerated(): Record<string, unknown> {
  return {
    "csv-v3-template.json": extractCsvTemplate(),
    "citation-codes.json": extractCitationCodes(),
    "source-manifest.json": buildSourceManifest(),
  };
}

function main(): void {
  const check = process.argv.includes("--check");
  const generated = buildAllGenerated();
  const drift: string[] = [];
  fs.mkdirSync(GENERATED_DIR, { recursive: true });
  for (const [file, value] of Object.entries(generated)) {
    const target = path.join(GENERATED_DIR, file);
    const next = `${JSON.stringify(value, null, 2)}\n`;
    if (check) {
      const current = fs.existsSync(target) ? JSON.parse(fs.readFileSync(target, "utf8")) : null;
      if (JSON.stringify(current) !== JSON.stringify(value)) drift.push(file);
    } else {
      fs.writeFileSync(target, next);
      console.info(`wrote ${path.relative(ROOT, target)}`);
    }
  }
  if (drift.length > 0) {
    console.error(
      `FAIL: generated ground truth drifted from docs/cpsc-ground-truth: ${drift.join(", ")}. Root-cause fix: run npm run ground-truth and review the diff; never hand-edit generated files.`,
    );
    process.exit(1);
  }
  if (check) console.info("PASS: generated ground truth matches docs/cpsc-ground-truth.");
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename)) {
  main();
}
