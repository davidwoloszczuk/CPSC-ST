import { describe, expect, it } from "vitest";
import { exportReviewedCsv, loadFixtureReview } from "./review-flow";

const NOW = "2026-12-30T15:00:00.000Z";

async function draftPaths(fixtureId: string, skuIndex = 0): Promise<string[]> {
  const page = await loadFixtureReview(fixtureId, NOW.slice(0, 10));
  return page?.drafts[skuIndex]?.fields.map((f) => f.path) ?? [];
}

describe("Gate 3 — review flow: approve every field, then export", () => {
  it("shows every record field with page + verbatim quote or an importer-entered marker", async () => {
    const page = await loadFixtureReview("fixture-a", NOW.slice(0, 10));
    const red = page?.drafts[0];
    expect(red?.sku).toBe("SKU-BS-101-RED");
    const primary = red?.fields.find((f) => f.path === "primaryProductId");
    expect(primary?.provenance).toMatchObject({ kind: "EXTRACTED", page: 1 });
    expect(red?.fields.find((f) => f.path === "newVersionId")?.provenance).toEqual({
      kind: "IMPORTER_ENTERED",
    });
    const citations = red?.fields.filter((f) => f.path.startsWith("labs.0.citationCodes.")) ?? [];
    expect(citations.length).toBeGreaterThan(0);
    for (const c of citations) expect(c.provenance.kind).toBe("EXTRACTED");
  });

  it("blocks the CSV until every field is approved", async () => {
    const paths = await draftPaths("fixture-a");
    const partial = await exportReviewedCsv({
      fixtureId: "fixture-a",
      skuIndex: 0,
      approvedPaths: paths.slice(1),
      now: NOW,
    });
    expect(partial.ok).toBe(false);
    if (!partial.ok) expect(partial.problems.join("\n")).toContain(`Not approved yet: ${paths[0]}`);
  });

  it("exports CSV V3 once every field is approved", async () => {
    const paths = await draftPaths("fixture-a");
    const result = await exportReviewedCsv({
      fixtureId: "fixture-a",
      skuIndex: 0,
      approvedPaths: paths,
      now: NOW,
    });
    if (!result.ok) throw new Error(result.problems.join("\n"));
    expect(result.filename).toBe("cpsc-csv-v3-SKU-BS-101-RED.csv");
    expect(result.csv).toContain("00812345001012");
  });

  it("rejects approvals for fields that are not on the draft", async () => {
    const result = await exportReviewedCsv({
      fixtureId: "fixture-a",
      skuIndex: 0,
      approvedPaths: ["doCertify"],
      now: NOW,
    });
    expect(result).toEqual({ ok: false, problems: ["Unknown field: doCertify"] });
  });

  it("rejects unknown fixtures", async () => {
    expect(await loadFixtureReview("../etc/passwd", "2026-12-30")).toBeNull();
  });
});
