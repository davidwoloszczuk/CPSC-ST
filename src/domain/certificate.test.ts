import { describe, expect, it } from "vitest";
import {
  CertificateRecordSchema,
  computeFiveYearRetentionUntil,
  validateCertificate,
} from "./certificate";
import { baseRecord } from "./test-support/certificate-fixture";

function issues(input: unknown): string[] {
  const r = validateCertificate(input);
  return r.ok ? [] : r.issues.map((i) => i.message);
}

describe("certificate record", () => {
  it("accepts a grounded CPC record", () => {
    expect(validateCertificate(baseRecord()).ok).toBe(true);
  });

  it("enforces ground-truth length limits without truncating", () => {
    expect(issues(baseRecord({ newVersionId: "V".repeat(20) })).join()).toContain("limit of 19");
    expect(issues(baseRecord({ productName: "x".repeat(251) })).join()).toContain("limit of 250");
  });

  it("rejects non-Latin text before upload", () => {
    expect(issues(baseRecord({ productName: "积木套装" })).join()).toContain("non-Latin");
  });

  it("rejects codes outside the CPSC lists", () => {
    const rec = baseRecord({
      labs: [{ type: "ITL", cpscLabId: "1099", citationCodes: ["1250"], isComponent: false }],
    });
    expect(issues(rec).join()).toContain('"1250" is not in the CPSC eFiling citation code list');
  });

  it("references an ITL by 4-digit CPSC ID only and never as a trade party", () => {
    expect(
      issues(
        baseRecord({
          labs: [{ type: "ITL", cpscLabId: "99", citationCodes: ["4.1"], isComponent: false }],
        }),
      ),
    ).not.toEqual([]);
    const withParty = {
      ...baseRecord(),
      labs: [
        {
          type: "ITL",
          cpscLabId: "1099",
          citationCodes: ["4.1"],
          isComponent: false,
          party: { gln: "1", isNew: false },
        },
      ],
    };
    expect(CertificateRecordSchema.safeParse(withParty).success).toBe(false);
  });

  it("lists each ITL once unless it is a component test", () => {
    const itl = {
      type: "ITL" as const,
      cpscLabId: "1099",
      citationCodes: ["4.1"],
      isComponent: false,
    };
    expect(issues(baseRecord({ labs: [itl, itl] })).join()).toContain("listed twice");
    expect(
      validateCertificate(
        baseRecord({
          labs: [itl, { ...itl, isComponent: true, componentDescription: "Paint A1" }],
        }),
      ).ok,
    ).toBe(true);
  });

  it("requires a GLN or Alternate ID and full details for new trade parties", () => {
    expect(issues(baseRecord({ manufacturer: { isNew: false } })).join()).toContain(
      "GLN or an Alternate ID",
    );
    expect(issues(baseRecord({ manufacturer: { gln: "1", isNew: true } })).join()).toContain(
      "must include name",
    );
  });

  it("allows exclusion-only certificates with no last test date and warns about the upload-date quirk", () => {
    const r = validateCertificate(
      baseRecord({ labs: [{ type: "NOL", exclusionCodes: ["4.14.6"] }], lastTestDate: null }),
    );
    expect(r.ok && r.warnings.map((w) => w.code)).toContain("EXCLUSION_ONLY_CERTIFICATE");
  });

  it("requires a last test date when testing is referenced", () => {
    expect(issues(baseRecord({ lastTestDate: null })).join()).toContain(
      "Last Test Date is required",
    );
  });

  it("warns, not errors, on a code the list does not mark for the type", () => {
    const r = validateCertificate(baseRecord({ certificateType: "GCC" }));
    expect(r.ok && r.warnings.some((w) => w.code === "CODE_NOT_MARKED_FOR_TYPE")).toBe(true);
  });

  it("retains records for five years per 16 CFR § 1110.17, clamping Feb 29", () => {
    expect(computeFiveYearRetentionUntil("2028-02-29")).toBe("2033-02-28");
  });
});
