import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CertificateDraftSchema, computeFiveYearRetentionUntil } from "./certificate";

const validDraft = {
  primaryProductId: "00012345678905",
  primaryProductIdType: "GTIN" as const,
  certificateType: "CPC" as const,
  productName: "Wooden Shape Sorter Toy",
  manufacturerId: "MFG-CN-001",
  manufactureDate: "2026-08-15",
  lastTestDate: "2026-08-20",
  citationCodes: ["16 CFR 1250"],
  recordsContactEmail: "compliance@importer.example",
  doCertify: false as const,
};

describe("CertificateDraftSchema", () => {
  it("accepts a valid uncertified draft", () => {
    const parsed = CertificateDraftSchema.safeParse(validDraft);
    expect(parsed.success).toBe(true);
  });

  it("rejects test dates earlier than manufacture dates", () => {
    const parsed = CertificateDraftSchema.safeParse({
      ...validDraft,
      lastTestDate: "2026-08-01",
    });
    expect(parsed.success).toBe(false);
  });

  it("property: always enforces 19-char max on primaryProductId", () => {
    fc.assert(
      fc.property(fc.string({ minLength: 20, maxLength: 60 }), (oversizedId) => {
        const parsed = CertificateDraftSchema.safeParse({
          ...validDraft,
          primaryProductId: oversizedId,
        });
        return !parsed.success;
      }),
    );
  });

  it("property: five-year retention advances year by exactly 5", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2020, max: 2050 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 28 }),
        (year, month, day) => {
          const mm = String(month).padStart(2, "0");
          const dd = String(day).padStart(2, "0");
          const entry = `${year}-${mm}-${dd}`;
          const until = computeFiveYearRetentionUntil(entry);
          return until === `${year + 5}-${mm}-${dd}`;
        },
      ),
    );
  });

  it("handles leap-day entry dates cleanly", () => {
    expect(computeFiveYearRetentionUntil("2024-02-29")).toBe("2029-02-28");
  });
});
