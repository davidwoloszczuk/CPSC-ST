import { extractText, getDocumentProxy } from "unpdf";
import { describe, expect, it } from "vitest";
import { demoHandoff, demoHandoffs } from "./demo-workspace";
import { handoffJson, renderHandoffPdf } from "./handoff-pdf";

const NOW = "2026-12-30T15:00:00.000Z";

describe("Gate 3 — Broker Handoff Sheet (JSON + 1-page PDF)", () => {
  it("blocks Incomplete and Awaiting Certification certificates", () => {
    const byStatus = new Map(demoHandoffs(NOW).map((h) => [h.version.registryStatus, h.result]));
    for (const status of ["Incomplete", "Awaiting Certification"] as const) {
      const result = byStatus.get(status);
      expect(result?.ok, status).toBe(false);
      expect(result?.issues[0]?.message).toContain("The Referenced Product was not found");
    }
    expect(byStatus.get("Complete")?.ok).toBe(true);
  });

  it("puts exactly the 3 Reference IDs plus SKU, type, FTZ flag and date in the JSON, characters intact", () => {
    const handoff = demoHandoff("ver-pr-2", NOW);
    if (!handoff?.result.ok) throw new Error("expected an allowed handoff");
    const json = JSON.parse(handoffJson(handoff.result.sheet));
    expect(Object.keys(json).sort()).toEqual(
      [
        "certificateType",
        "createdOn",
        "ftzFlag",
        "kind",
        "notices",
        "pg02PriProductId",
        "pg02PrivVersionId",
        "pg14CertifierId",
        "sku",
      ].sort(),
    );
    expect(json.pg14CertifierId).toBe("SN-CERT 0042");
    expect(json.pg02PriProductId).toBe("Prod #12-b.x");
    expect(json.pg02PrivVersionId).toBe("v1.0_RC-2b");
  });

  it("renders one page whose text carries the Reference IDs verbatim", async () => {
    const handoff = demoHandoff("ver-red-1", NOW);
    if (!handoff?.result.ok) throw new Error("expected an allowed handoff");
    const bytes = await renderHandoffPdf(handoff.result.sheet);
    const doc = await getDocumentProxy(new Uint8Array(bytes));
    expect(doc.numPages).toBe(1);
    const { text } = await extractText(doc, { mergePages: true });
    for (const id of [
      "Cert_ID.07-a/B",
      "00812345001012",
      "BS101-RED-V1",
      "SKU-BS-101-RED",
      "WITHDRAWAL",
    ]) {
      expect(text).toContain(id);
    }
    expect(text).toContain("does NOT retroactively negate");
  });
});
