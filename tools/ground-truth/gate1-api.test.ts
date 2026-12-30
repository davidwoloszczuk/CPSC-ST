import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  API_EXPORT_ASYNC_MAX,
  API_EXPORT_SYNC_MAX,
  API_LAB_TYPES,
  API_LOT_ASSIGNED_BY,
  API_POC_TYPES,
  API_PRIMARY_PRODUCT_ID_TYPES,
  API_SPEC_QUOTES,
  CPSC_ENDPOINTS,
  CPSC_ERROR_DICTIONARY,
} from "../../src/integrations/cpsc";
import { EXTRACTED_DIR } from "./extract";
import {
  MAX_FRAGMENT_GAP,
  extractedText,
  fragmentsInOrder,
  isVerbatim,
  normalizeForQuote,
  quoteText,
} from "./quote";

const API = "eFiling-API-Specifications_V4.txt";

function dictionaryCodesInPdf(): string[] {
  const raw = fs.readFileSync(path.join(EXTRACTED_DIR, API), "utf8");
  const table = raw.slice(raw.search(/errorCode\s+errorMessage\s+errorField/));
  return [...table.matchAll(/^\s*([123]\d{3})\s/gm)].map((m) => m[1] ?? "").sort();
}

describe("Gate 1 — CPSC API V4 constants match the specification PDF", () => {
  it("every endpoint name and method is quoted from the endpoint list", () => {
    for (const [name, def] of Object.entries(CPSC_ENDPOINTS)) {
      expect(isVerbatim(API, def.quote), name).toBe(true);
      expect(def.quote).toBe(`${name} (${def.method})`);
    }
  });

  it("every enum and limit quote is verbatim", () => {
    for (const [id, quote] of Object.entries(API_SPEC_QUOTES))
      expect(isVerbatim(API, quote), id).toBe(true);
    expect(API_SPEC_QUOTES.primaryProductIdTypes).toContain(
      API_PRIMARY_PRODUCT_ID_TYPES.join(", "),
    );
    for (const v of API_POC_TYPES) expect(API_SPEC_QUOTES.pocTypes).toContain(`"${v}"`);
    for (const v of API_LAB_TYPES) expect(quoteText(API_SPEC_QUOTES.labTypes)).toContain(`"${v}"`);
    for (const v of API_LOT_ASSIGNED_BY)
      expect(quoteText(API_SPEC_QUOTES.lotAssignedBy)).toContain(`"${v}"`);
    expect(API_SPEC_QUOTES.exportSyncMax).toContain(API_EXPORT_SYNC_MAX.toLocaleString("en-US"));
    expect(API_SPEC_QUOTES.exportAsyncMax).toContain(API_EXPORT_ASYNC_MAX.toLocaleString("en-US"));
  });

  it("every error-dictionary entry matches its row in the Error Code Dictionary", () => {
    const text = extractedText(API);
    const dictionary = text.slice(text.indexOf("errorCode errorMessage errorField"));
    for (const [code, entry] of Object.entries(CPSC_ERROR_DICTIONARY)) {
      const start = dictionary.indexOf(`${code} `);
      expect(start, code).toBeGreaterThanOrEqual(0);
      const row = dictionary.slice(start + code.length + 1, start + code.length + 1 + 260);
      const withoutField = normalizeForQuote(row.split(entry.field).join(" "));
      expect(withoutField.startsWith(normalizeForQuote(entry.message)), `${code}: ${row}`).toBe(
        true,
      );
      expect(row.includes(entry.field), `${code} field`).toBe(true);
    }
    expect(Object.keys(CPSC_ERROR_DICTIONARY).sort()).toEqual(dictionaryCodesInPdf());
  });

  it("fragment quotes must appear in order and close together", () => {
    const text = "alpha beta gamma delta";
    expect(fragmentsInOrder(text, ["alpha", "gamma"])).toBe(true);
    expect(fragmentsInOrder(text, ["gamma", "alpha"])).toBe(false);
    expect(fragmentsInOrder(text, [])).toBe(false);
    expect(fragmentsInOrder(text, ["alpha", ""])).toBe(false);
    const far = `alpha ${"x".repeat(MAX_FRAGMENT_GAP + 5)} gamma`;
    expect(fragmentsInOrder(far, ["alpha", "gamma"])).toBe(false);
  });
});
