import { describe, expect, it } from "vitest";
import {
  type CertificateVersion,
  checkCsvUploadIntent,
  editingGracePeriod,
  ftzReadiness,
  retentionUntil,
} from "./workspace";

const version = (over: Partial<CertificateVersion> = {}): CertificateVersion => ({
  id: "v1",
  skuId: "s1",
  certificateType: "CPC",
  versionId: "BS101-RED-V1",
  registryStatus: "Complete",
  certifiedAt: "2026-12-01T00:00:00.000Z",
  createdOn: "2026-12-01",
  supersedesVersionId: null,
  certifier: { name: "BrightBlock Imports LLC", certifierId: "CERT-1" },
  testRecordsPoc: "Importer",
  ftz: { mode: "NONE" },
  ...over,
});

describe("48-hour grace period (CSV Guide V3)", () => {
  const certifiedAt = "2026-12-30T00:00:00.000Z";
  it("is active for 48h after certification", () => {
    expect(editingGracePeriod("Complete", certifiedAt, "2026-12-31T23:00:00.000Z").active).toBe(
      true,
    );
    expect(editingGracePeriod("Complete", certifiedAt, "2027-01-01T00:00:01.000Z").active).toBe(
      false,
    );
  });
  it("blocks a new Version ID via CSV during grace but allows a warned update", () => {
    const now = "2026-12-30T12:00:00.000Z";
    expect(
      checkCsvUploadIntent(
        { kind: "NEW_VERSION", currentVersionId: "a", newVersionId: "b" },
        "Complete",
        certifiedAt,
        now,
      ),
    ).toMatchObject({ allowed: false, severity: "BLOCKER" });
    expect(
      checkCsvUploadIntent(
        { kind: "DATA_UPDATE", currentVersionId: "a", newVersionId: "a" },
        "Complete",
        certifiedAt,
        now,
      ),
    ).toMatchObject({ allowed: true, severity: "WARNING" });
  });
  it("blocks edits to Complete certificates after grace", () => {
    expect(
      checkCsvUploadIntent(
        { kind: "DATA_UPDATE", currentVersionId: "a", newVersionId: "a" },
        "Complete",
        certifiedAt,
        "2027-02-01T00:00:00.000Z",
      ).allowed,
    ).toBe(false);
  });
});

describe("FTZ readiness (operator-verified)", () => {
  it("flags pre-existing zone stock withdrawn after Jan 8 2027", () => {
    const r = ftzReadiness(
      version({
        registryStatus: "Incomplete",
        ftz: { mode: "WITHDRAWAL", admittedOn: "2026-10-01", plannedWithdrawalOn: "2027-02-01" },
      }),
      "2026-12-30",
    );
    expect(r).toMatchObject({ level: "ACTION_REQUIRED", preExistingZoneStock: true });
  });
  it("is ready when Complete", () => {
    expect(
      ftzReadiness(version({ ftz: { mode: "ADMISSION", admittedOn: "2027-01-10" } }), "2026-12-30")
        .level,
    ).toBe("READY");
  });
  it("keeps the certificate version for 5 years (16 CFR § 1110.17)", () => {
    expect(retentionUntil(version())).toBe("2031-12-01");
  });
});
