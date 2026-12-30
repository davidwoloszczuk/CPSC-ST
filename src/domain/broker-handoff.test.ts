import { describe, expect, it } from "vitest";
import { buildBrokerHandoff, effectivePgaStatus } from "./broker-handoff";
import { baseRecord, signed } from "./test-support/certificate-fixture";

const input = (
  status: "Complete" | "Incomplete" | "Awaiting Certification",
  ids = { certifier: "CERT-1", product: "00812345001012", version: "BS101-RED-V1" },
) => ({
  certificate: signed(baseRecord({ primaryProductId: ids.product, newVersionId: ids.version })),
  certifierId: ids.certifier,
  registryStatus: status,
  sku: "SKU-BS-101-RED",
  ftz: { mode: "NONE" as const },
  createdOn: "2026-12-30",
});

describe("broker handoff sheet", () => {
  it.each(["Awaiting Certification", "Incomplete"] as const)(
    "blocks handoff for %s certificates",
    (status) => {
      const r = buildBrokerHandoff(input(status));
      expect(r.ok).toBe(false);
      expect(r.issues[0]?.message).toContain("The Referenced Product was not found");
    },
  );

  it("preserves exact punctuation, spacing and case on the three reference IDs", () => {
    const ids = { certifier: "Cert_ID.07-a/B", product: "Prod #12-b.x", version: "v1.0_RC-2b" };
    const r = buildBrokerHandoff(input("Complete", ids));
    expect(
      r.ok && [r.sheet.pg14CertifierId, r.sheet.pg02PriProductId, r.sheet.pg02PrivVersionId],
    ).toEqual([ids.certifier, ids.product, ids.version]);
  });

  it("keeps stray spaces verbatim but warns about them", () => {
    const r = buildBrokerHandoff(
      input("Complete", { certifier: " CERT  1", product: "P1", version: "V1" }),
    );
    expect(r.ok && r.sheet.pg14CertifierId).toBe(" CERT  1");
    expect(r.issues.filter((i) => i.severity === "WARNING")).toHaveLength(2);
  });

  it("contains only the allowed reference fields", () => {
    const r = buildBrokerHandoff(input("Complete"));
    expect(r.ok && Object.keys(r.sheet).sort()).toEqual(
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
  });

  it("treats a later Reject as a warning unless escalated", () => {
    expect(
      effectivePgaStatus([
        { status: "May Proceed", receivedAt: "1" },
        { status: "Reject", receivedAt: "2" },
      ]).status,
    ).toBe("May Proceed");
    expect(
      effectivePgaStatus([
        { status: "May Proceed", receivedAt: "1" },
        { status: "Hold Intact", receivedAt: "2" },
      ]).status,
    ).toBe("Hold Intact");
  });
});
