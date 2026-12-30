import { describe, expect, it } from "vitest";
import { approveField, isSignedOffCertificate, signOff, startReview } from "./sign-off";
import { APPROVED_AT, IMPORTER, approveAll, baseRecord } from "./test-support/certificate-fixture";

describe("mandatory importer sign-off", () => {
  it("blocks sign-off while any field is unapproved", () => {
    const draft = startReview("d", baseRecord(), {});
    const partly = approveField(draft, "productName", IMPORTER, APPROVED_AT);
    const r = signOff(partly, { userId: IMPORTER, signedAt: APPROVED_AT });
    expect(r.ok).toBe(false);
    expect(!r.ok && r.unapproved.length).toBe(draft.reviews.length - 1);
  });

  it("brands only fully approved, valid records", () => {
    const r = signOff(approveAll(startReview("d", baseRecord(), {})), {
      userId: IMPORTER,
      signedAt: APPROVED_AT,
    });
    expect(r.ok && isSignedOffCertificate(r.certificate)).toBe(true);
    expect(isSignedOffCertificate({ ...baseRecord() })).toBe(false);
  });

  it("refuses to sign an invalid record even when every field is approved", () => {
    const r = signOff(
      approveAll(startReview("d", baseRecord({ newVersionId: "V".repeat(30) }), {})),
      {
        userId: IMPORTER,
        signedAt: APPROVED_AT,
      },
    );
    expect(r.ok).toBe(false);
  });

  it("carries extracted provenance beside each field", () => {
    const draft = startReview("d", baseRecord(), {
      productName: {
        kind: "EXTRACTED",
        documentId: "fixture-a",
        page: 1,
        quote: "Wooden Building Set",
        origin: "RULE",
      },
    });
    expect(draft.reviews.find((r) => r.path === "productName")?.provenance).toMatchObject({
      page: 1,
    });
  });
});
