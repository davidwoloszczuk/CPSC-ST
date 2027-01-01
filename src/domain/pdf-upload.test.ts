import fs from "node:fs";
import path from "node:path";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  MAX_PDF_UPLOAD_BYTES,
  declaresEncryption,
  hasPdfMagicBytes,
  inspectPdfUpload,
  latinTextReport,
} from "./pdf-upload";

const ascii = (s: string) => new TextEncoder().encode(s);
const fixture = new Uint8Array(
  fs.readFileSync(
    path.join(process.cwd(), "tests", "fixtures", "fixture-a-multi-sku-eurofins-addendum.pdf"),
  ),
);
const candidate = (bytes: Uint8Array, fileName = "report.pdf", size = bytes.length) => ({
  fileName,
  size,
  bytes,
});

describe("PDF upload guard — magic bytes", () => {
  it("accepts a real lab report PDF", () => {
    expect(inspectPdfUpload(candidate(fixture))).toEqual({ ok: true, warnings: [] });
  });

  it("rejects files that do not start with %PDF-", () => {
    for (const body of ["PK\u0003\u0004zip", "<html>%PDF-1.7", " %PDF-1.7", "%PDF1.7"]) {
      const result = inspectPdfUpload(candidate(ascii(body)));
      expect(result).toMatchObject({ ok: false, code: "NOT_A_PDF" });
    }
  });

  it("property: any byte string without the %PDF- prefix is rejected as NOT_A_PDF", () => {
    let runs = 0;
    fc.assert(
      fc.property(fc.uint8Array({ minLength: 1, maxLength: 64 }), (bytes) => {
        fc.pre(!hasPdfMagicBytes(bytes));
        runs++;
        const result = inspectPdfUpload(candidate(bytes));
        return result.ok === false && result.code === "NOT_A_PDF";
      }),
      { numRuns: 1000, seed: 20261231 },
    );
    expect(runs).toBeGreaterThanOrEqual(900);
  });

  it("property: magic-byte detection reads only the first five bytes", () => {
    fc.assert(
      fc.property(fc.uint8Array({ maxLength: 64 }), (tail) => {
        const bytes = new Uint8Array([...ascii("%PDF-"), ...tail]);
        return hasPdfMagicBytes(bytes);
      }),
      { numRuns: 500, seed: 7 },
    );
  });
});

describe("PDF upload guard — size, emptiness, name", () => {
  it("rejects empty files", () => {
    expect(inspectPdfUpload(candidate(new Uint8Array(0)))).toMatchObject({
      ok: false,
      code: "EMPTY_FILE",
    });
  });

  it("rejects files over the limit by declared size or actual bytes, and accepts exactly the limit", () => {
    expect(inspectPdfUpload(candidate(fixture, "r.pdf", MAX_PDF_UPLOAD_BYTES + 1))).toMatchObject({
      ok: false,
      code: "TOO_LARGE",
    });
    const atLimit = new Uint8Array(MAX_PDF_UPLOAD_BYTES);
    atLimit.set(ascii("%PDF-1.7\n"));
    expect(inspectPdfUpload(candidate(atLimit)).ok).toBe(true);
    const over = new Uint8Array(MAX_PDF_UPLOAD_BYTES + 1);
    over.set(ascii("%PDF-1.7\n"));
    expect(inspectPdfUpload(candidate(over, "r.pdf", 10))).toMatchObject({ code: "TOO_LARGE" });
  });

  it("rejects path-like or blank names", () => {
    for (const name of ["", "   ", "../etc/passwd.pdf", "C:\\x\\r.pdf", "a\0.pdf", "x".repeat(256)])
      expect(inspectPdfUpload(candidate(fixture, name))).toMatchObject({ code: "BAD_FILE_NAME" });
  });

  it("warns, without rejecting, on a non-Latin name or a missing .pdf extension", () => {
    const result = inspectPdfUpload(candidate(fixture, "检测报告"));
    expect(result.ok).toBe(true);
    if (result.ok)
      expect(result.warnings.map((w) => w.code).sort()).toEqual([
        "NON_LATIN_FILE_NAME",
        "NOT_PDF_EXTENSION",
      ]);
  });
});

describe("PDF upload guard — encryption", () => {
  it("rejects a PDF whose trailer references an /Encrypt dictionary", () => {
    const bytes = ascii("%PDF-1.7\n1 0 obj<<>>endobj\ntrailer\n<< /Root 1 0 R /Encrypt 5 0 R >>\n");
    expect(declaresEncryption(bytes)).toBe(true);
    expect(inspectPdfUpload(candidate(bytes))).toMatchObject({ ok: false, code: "ENCRYPTED_PDF" });
  });

  it("detects /Encrypt at the very end of the file", () => {
    expect(declaresEncryption(ascii("%PDF-1.4 /Encrypt"))).toBe(true);
  });

  it("does not flag longer names that merely start with Encrypt", () => {
    expect(declaresEncryption(ascii("%PDF-1.4 /EncryptedPayload /Encrypting"))).toBe(false);
  });

  it("does not flag the unencrypted fixtures", () => {
    for (const f of fs.readdirSync(path.join(process.cwd(), "tests", "fixtures"))) {
      if (!f.endsWith(".pdf")) continue;
      const bytes = new Uint8Array(
        fs.readFileSync(path.join(process.cwd(), "tests", "fixtures", f)),
      );
      expect(declaresEncryption(bytes), f).toBe(false);
    }
  });
});

describe("English/Latin text report", () => {
  it("lists the pages that contain non-Latin text with a short sample", () => {
    expect(
      latinTextReport([
        { page: 1, text: "Test report 16 CFR 1303" },
        { page: 2, text: "检测报告 Lead" },
      ]),
    ).toEqual({ latinOnly: false, pagesWithNonLatin: [2], sample: "检测报告" });
  });

  it("treats Latin letters and typographic punctuation as clean (fields are checked strictly later)", () => {
    expect(latinTextReport([{ page: 1, text: "Café — ASTM F963 “PASS”" }]).latinOnly).toBe(true);
  });

  it("flags letters from other scripts such as Cyrillic", () => {
    expect(latinTextReport([{ page: 3, text: "Отчет" }]).pagesWithNonLatin).toEqual([3]);
  });
});
