import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { ExtractionResultSchema, createEmptyExtractionResult } from "./candidate-draft";

describe("ExtractionResultSchema", () => {
  it("creates an uncertified empty extraction result", () => {
    const result = createEmptyExtractionResult("doc-001", "LAB_REPORT_PDF");
    expect(result.doCertify).toBe(false);
    expect(result.candidates).toEqual([]);
  });

  it("property: rejects out-of-range confidence values", () => {
    fc.assert(
      fc.property(
        fc.double({ noNaN: true }).filter((n) => n < 0 || n > 1),
        (badConfidence) => {
          const parsed = ExtractionResultSchema.safeParse({
            documentId: "doc-002",
            sourceType: "INVOICE_PDF",
            candidates: [
              {
                fieldName: "productName",
                extractedValue: "Sample",
                confidence: badConfidence,
                sourcePage: 1,
                requiresHumanReview: true,
              },
            ],
            doCertify: false,
          });
          return !parsed.success;
        },
      ),
    );
  });
});
