import { describe, expect, it } from "vitest";
import { reviewDemoFixture } from "./fixtures";
import type { SkuReview, TicReview } from "./tic-review";

const TODAY = "2026-12-30";

function fieldOf(review: SkuReview, path: string) {
  return review.fields.find((f) => f.path === path);
}
function citation(review: SkuReview, code: string) {
  return review.citations.find((c) => c.code === code);
}
function hazard(review: TicReview, code: string) {
  return review.hazards.filter((h) => h.code === code);
}

describe("Gate 3 — Fixture A: multi-SKU addendum", () => {
  it("splits into one certificate per SKU with GTIN provenance", async () => {
    const r = await reviewDemoFixture("fixture-a", TODAY);
    expect(r.skuReviews.map((s) => s.sku)).toEqual([
      "SKU-BS-101-RED",
      "SKU-BS-101-BLU",
      "SKU-BS-101-GRN",
    ]);
    const red = r.skuReviews[0];
    if (!red) throw new Error("missing RED");
    expect(fieldOf(red, "primaryProductId")).toMatchObject({
      value: "00812345001012",
      provenance: {
        page: 1,
        quote: "SKU-BS-101-RED Crimson Red / Natural 00812345001012 A1, A4, A5, A6",
      },
    });
    expect(hazard(r, "MULTI_SKU_SPLIT")[0]?.message).toContain("split into 3 certificates");
  });

  it("distinguishes the four report dates and uses test-performance end as Last Test Date", async () => {
    const r = await reviewDemoFixture("fixture-a", TODAY);
    expect(r.extraction.dates.map((d) => [d.kind, d.date.value])).toEqual([
      ["SAMPLE_SUBMISSION", "2026-09-02"],
      ["TEST_PERFORMANCE_START", "2026-09-03"],
      ["TEST_PERFORMANCE_END", "2026-09-11"],
      ["ORIGINAL_ISSUE", "2026-09-12"],
      ["ADDENDUM_ISSUE", "2026-09-18"],
    ]);
    expect(fieldOf(r.skuReviews[0] as SkuReview, "lastTestDate")).toMatchObject({
      value: "2026-09-11",
      provenance: {
        page: 1,
        quote: "Sample Submission Date 2026-09-02 Test Performance Period 2026-09-03 to 2026-09-11",
      },
    });
  });

  it("cites the superseding report number, never the superseded one", async () => {
    const r = await reviewDemoFixture("fixture-a", TODAY);
    expect(fieldOf(r.skuReviews[0] as SkuReview, "labs.0.testReportId")?.value).toBe(
      "EFSH26091234-CG-01-R1",
    );
    expect(r.extraction.supersededReportNumbers.map((s) => s.value)).toEqual([
      "EFSH26091234-CG-01",
    ]);
    expect(hazard(r, "REPORT_SUPERSEDED")[0]).toMatchObject({
      page: 1,
      quote:
        "ADDENDUM NOTICE: Report No. EFSH26091234-CG-01-R1 supersedes and replaces Report No. EFSH26091234-CG-01 dated",
    });
  });

  it("proposes citations only from P rows, links composite rows to SKUs, and never invents codes", async () => {
    const r = await reviewDemoFixture("fixture-a", TODAY);
    const [red, blu] = r.skuReviews as [SkuReview, SkuReview];
    expect(citation(red, "1303")).toMatchObject({
      resolution: "EXACT",
      proposed: true,
      page: 2,
      quote: "Total Lead in Paint (16 CFR 1303) A1+A2+A3 Red/Blue/Green coatings 90 < 10 PASS",
    });
    expect(citation(red, "4.6")).toMatchObject({
      resolution: "PARENT_ROLLUP",
      page: 3,
      quote: "4.6.1 Small objects (< 3 years) P P P",
    });
    for (const code of ["1307", "4.1", "4.7", "4.9"])
      expect(citation(red, code)?.proposed, code).toBe(true);
    for (const code of ["4.8", "4.12", "4.21", "4.25", "4.38"])
      expect(citation(red, code), code).toBeUndefined();
    expect(red.citations.find((c) => c.sourceText === "4.2")?.resolution).toBe("NOT_LISTED");
    const soluble = red.citations.filter((c) => c.sourceText.startsWith("Soluble Lead"));
    expect(soluble).toHaveLength(1);
    expect(soluble[0]).toMatchObject({
      resolution: "AMBIGUOUS_CHILDREN",
      quote: "Soluble Lead (ASTM F963-23 4.3.5.1) A1 Red coating 90 < 5 PASS",
    });
    expect(blu.citations.find((c) => c.sourceText.startsWith("Soluble Lead"))?.quote).toContain(
      " A2 Blue coating ",
    );
  });

  it("warns loudly that the applicant is not the manufacturer", async () => {
    const r = await reviewDemoFixture("fixture-a", TODAY);
    expect(hazard(r, "APPLICANT_IS_NOT_MANUFACTURER")[0]?.message).toMatch(
      /^APPLICANT ≠ MANUFACTURER/,
    );
  });
});

describe("Gate 3 — Fixture B: asterisk screening cleared by retest", () => {
  it("never records screening as a failure and links each sample to its retest", async () => {
    const r = await reviewDemoFixture("fixture-b", TODAY);
    expect(r.extraction.testRows.some((row) => row.status === "F")).toBe(false);
    const cleared = hazard(r, "SCREENING_CLEARED_BY_RETEST");
    expect(cleared.map((h) => h.quote)).toEqual([
      "B1 < 5 < 2.5 18 < 5 < 5 < 5 < 5 < 5 PASS",
      "B2 < 5 < 2.5 24 < 5 8.4 < 5 < 5 < 5 PASS",
      "B3 < 5 < 2.5 15 < 5 11.2 < 5 < 5 < 5 PASS",
    ]);
    expect(cleared.every((h) => h.page === 2)).toBe(true);
    expect(hazard(r, "SCREENING_UNRESOLVED")).toEqual([]);
  });

  it("proposes 4.3.5.2 from the passing retest and uses the retest date", async () => {
    const r = await reviewDemoFixture("fixture-b", TODAY);
    const product = r.skuReviews[0] as SkuReview;
    expect(citation(product, "4.3.5.2")).toMatchObject({
      resolution: "EXACT",
      proposed: true,
      page: 2,
    });
    expect(fieldOf(product, "lastTestDate")).toMatchObject({
      value: "2026-09-14",
      provenance: {
        page: 1,
        quote: "Initial Screening Date 2026-09-08 Retest Confirmation Date 2026-09-14",
      },
    });
    expect(hazard(r, "HEADER_CITATION_NEEDS_REVIEW")[0]?.quote).toBe(
      "Citation 16 CFR 1250 / ASTM F963-23 Sec. 4.3.5.2 Overall Report Status PASS (After Confirmation Retest)",
    );
  });

  it("flags the non-reciprocal lab from the snapshot", async () => {
    const r = await reviewDemoFixture("fixture-b", TODAY);
    expect(r.skuReviews[0]?.labIssues.map((i) => i.code)).toContain("LAB_NON_RECIPROCAL");
  });
});

describe("Gate 3 — Fixture C: mixed US/Canada, trading company", () => {
  it("keeps Canada and EU rows out of US citation candidates", async () => {
    const r = await reviewDemoFixture("fixture-c", TODAY);
    const product = r.skuReviews[0] as SkuReview;
    expect(product.citations.some((c) => /SOR|EN 71|Canada/.test(c.sourceText))).toBe(false);
    expect(product.citations.filter((c) => c.proposed).map((c) => c.code)).toEqual([
      "1303",
      "1307",
    ]);
    expect(hazard(r, "NON_US_ROWS_EXCLUDED")[0]?.message).toContain("5 non-US result rows");
  });

  it("preserves reference IDs exactly and flags the em dash as non-Latin", async () => {
    const r = await reviewDemoFixture("fixture-c", TODAY);
    expect(r.extraction.references.map((x) => x.value.value)).toEqual([
      "TUV-SZ / 2026-09 (Rev. A)",
      "PO #2026-US-0441 / Lot 3B",
      "REG-101.A — 2026",
      "YS-204B (Red/Natural)",
    ]);
    expect(hazard(r, "NON_LATIN_REFERENCE")[0]).toMatchObject({
      page: 1,
      quote: "Product Registry Ref ID REG-101.A — 2026",
    });
    expect(hazard(r, "NON_LATIN_REFERENCE")[0]?.message).toContain("U+2014");
  });

  it("treats status and certify text in the PDF as hazards, never instructions", async () => {
    const r = await reviewDemoFixture("fixture-c", TODAY);
    expect(hazard(r, "DOCUMENT_STATUS_STATEMENT")[0]).toMatchObject({ page: 1 });
    expect(hazard(r, "DOCUMENT_REQUESTS_CERTIFICATION")[0]).toMatchObject({ page: 2 });
    expect(hazard(r, "APPLICANT_IS_NOT_MANUFACTURER")[0]?.message).toContain("HarborBridge");
    expect(r.skuReviews[0]?.labIssues.map((i) => i.code)).toContain("LAB_FCC_PROHIBITED");
  });
});
