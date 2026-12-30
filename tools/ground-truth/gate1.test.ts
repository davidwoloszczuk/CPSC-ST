import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  CITATION_CODES,
  CSV_V3_LAB1_BLOCK,
  CSV_V3_LAB2_BLOCK,
  CSV_V3_LENGTH_LIMITS,
  CSV_V3_LENGTH_LIMIT_PROVENANCE,
  CSV_V3_REQUIRED_HEADERS,
  CSV_V3_TEMPLATE_HEADERS,
  PDF_FACTS,
  TESTING_EXCLUSIONS,
} from "../../src/domain/ground-truth";
import {
  GENERATED_DIR,
  GROUND_TRUTH_DIR,
  SOURCE_FILES,
  buildAllGenerated,
  sha256,
  textSha256,
} from "./extract";
import { extractedText, normalizeForQuote } from "./quote";

describe("Gate 1 — ground-truth presence and integrity", () => {
  it("has every required ground-truth source file (STOP if missing)", () => {
    const missing = Object.values(SOURCE_FILES).filter(
      (f) => !fs.existsSync(path.join(GROUND_TRUTH_DIR, f)),
    );
    expect(missing, `MISSING GROUND TRUTH — STOP: ${missing.join(", ")}`).toEqual([]);
  });

  it("matches the SHA-256 prefixes recorded in docs/cpsc-ground-truth/README.md", () => {
    const readme = fs.readFileSync(path.join(GROUND_TRUTH_DIR, "README.md"), "utf8");
    const rows = [...readme.matchAll(/\| `([^`]+)` \|[^|]*\|[^|]*\| `([0-9a-f]+)\.\.\.` \|/g)];
    expect(rows.length).toBeGreaterThanOrEqual(8);
    for (const [, file, prefix] of rows) {
      if (!file || !prefix) continue;
      const actual = sha256(fs.readFileSync(path.join(GROUND_TRUTH_DIR, file)));
      expect(
        actual.startsWith(prefix),
        `${file} SHA-256 ${actual} does not start with ${prefix}`,
      ).toBe(true);
    }
  });

  it("committed generated JSON equals a fresh extraction (no hand edits, no drift)", () => {
    for (const [file, value] of Object.entries(buildAllGenerated())) {
      const committed = JSON.parse(fs.readFileSync(path.join(GENERATED_DIR, file), "utf8"));
      expect(committed, `${file} drifted — run npm run ground-truth`).toEqual(value);
    }
  });

  it("extracted PDF text was produced from the current PDFs", () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(GENERATED_DIR, "source-manifest.json"), "utf8"),
    ) as {
      extractedText: { file: string; fromPdf: string; pdfSha256: string; textSha256: string }[];
    };
    for (const entry of manifest.extractedText) {
      expect(sha256(fs.readFileSync(path.join(GROUND_TRUTH_DIR, entry.fromPdf)))).toBe(
        entry.pdfSha256,
      );
      expect(textSha256(fs.readFileSync(path.join(GROUND_TRUTH_DIR, entry.file)))).toBe(
        entry.textSha256,
      );
    }
  });

  it("extracted text is stored with LF line endings so Windows and Linux hash it the same", () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(GENERATED_DIR, "source-manifest.json"), "utf8"),
    ) as { extractedText: { file: string }[] };
    for (const entry of manifest.extractedText) {
      const text = fs.readFileSync(path.join(GROUND_TRUTH_DIR, entry.file), "utf8");
      expect(text.includes("\r"), `${entry.file} contains CR; run npm run ground-truth:pdf`).toBe(
        false,
      );
    }
  });

  it("text hashes ignore CRLF vs LF, so a Windows checkout cannot drift from CI", () => {
    const lf = Buffer.from("Labs\n\ntype ITL\n", "utf8");
    const crlf = Buffer.from("Labs\r\n\r\ntype ITL\r\n", "utf8");
    expect(textSha256(crlf)).toBe(textSha256(lf));
    expect(textSha256(Buffer.from("Labs\ntype LAB\n"))).not.toBe(textSha256(lf));
  });
});

describe("Gate 1 — lookup proof (citation & exclusion codes)", () => {
  it("renders codes exactly as Excel displays them, so 4.1 and 4.10 stay distinct", () => {
    const byCode = new Map(CITATION_CODES.map((c) => [c.code, c]));
    expect(byCode.get("4.1")?.regulation).toBe("ASTM F963: Material quality");
    expect(byCode.get("4.10")?.regulation).toBe("ASTM F963: Wires or Rods");
    expect(byCode.get("4.3")).toBeUndefined();
    expect(byCode.get("4.30")?.regulation).toBe("ASTM F963: Toy Gun Marking");
    expect(byCode.get("1250.4")?.regulation).toContain("Water Beads");
    expect(byCode.get("1278a")?.cpc).toBe(true);
  });

  it("has no duplicate citation or testing-exclusion codes", () => {
    const codes = CITATION_CODES.map((c) => c.code);
    expect(new Set(codes).size).toBe(codes.length);
    const exclusions = TESTING_EXCLUSIONS.map((e) => e.code);
    expect(new Set(exclusions).size).toBe(exclusions.length);
    expect(codes.length).toBe(123);
    expect(exclusions.length).toBe(53);
  });

  it("every exclusion's applicable citation exists in the citation list", () => {
    const codes = new Set(CITATION_CODES.map((c) => c.code));
    const orphans = TESTING_EXCLUSIONS.filter((e) => !codes.has(e.applicableCitation));
    expect(orphans.map((o) => `${o.code} -> ${o.applicableCitation}`)).toEqual([]);
  });

  it("documents the ground-truth conflict: guidance says 3-14 chars, list contains shorter codes", () => {
    const short = CITATION_CODES.filter((c) => c.code.length < 3).map((c) => c.code);
    expect(short).toEqual(["5", "6", "7"]);
  });
});

describe("Gate 1 — schema proof (CSV V3 headers & PDF facts)", () => {
  it("every PDF-derived fact is a verbatim quote of the extracted ground-truth text", () => {
    const missing = PDF_FACTS.filter(
      (f) => !extractedText(f.file).includes(normalizeForQuote(f.quote)),
    );
    expect(missing.map((f) => `${f.id}: "${f.quote}"`)).toEqual([]);
  });

  it("every length limit is backed by a fact whose quote contains that number", () => {
    const facts = new Map(PDF_FACTS.map((f) => [f.id, f]));
    for (const [header, limit] of Object.entries(CSV_V3_LENGTH_LIMITS)) {
      const factId = CSV_V3_LENGTH_LIMIT_PROVENANCE[header];
      expect(factId, `no provenance for ${header}`).toBeDefined();
      const fact = factId ? facts.get(factId) : undefined;
      expect(fact, `missing fact ${factId}`).toBeDefined();
      expect(fact?.quote).toMatch(new RegExp(`\\b${limit}\\b`));
    }
  });

  it("required headers and length-limited headers exist verbatim in the V3 template", () => {
    const template = new Set(CSV_V3_TEMPLATE_HEADERS);
    for (const h of CSV_V3_REQUIRED_HEADERS) expect(template.has(h), h).toBe(true);
    for (const h of Object.keys(CSV_V3_LENGTH_LIMITS)) {
      const concrete = h.replace("{#}", "1");
      expect(template.has(concrete), concrete).toBe(true);
    }
  });

  it("template exposes a full Lab 1 block and a short Lab 2 block", () => {
    expect(CSV_V3_LAB1_BLOCK).toHaveLength(21);
    expect(CSV_V3_LAB2_BLOCK).toEqual([
      "Lab 2 Type",
      "Lab 2 Is New?",
      "Lab 2 CPSC-ID",
      "Lab 2 Alternate ID",
      "Lab 2 Citation Codes",
      "Lab 2 Test Report ID",
      "Lab 2 Test URL",
      "Lab 2 Test Report Access Key",
      "Lab 2 Is Component?",
      "Lab 2 Component Description",
    ]);
  });
});
