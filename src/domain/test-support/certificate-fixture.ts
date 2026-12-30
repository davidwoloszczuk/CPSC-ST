import type { CertificateRecord } from "../certificate";
import {
  type CertificateUnderReview,
  type SignedOffCertificate,
  approveField,
  signOff,
  startReview,
} from "../sign-off";

export const APPROVED_AT = "2026-12-30T10:00:00.000Z";
export const IMPORTER = "importer-user-1";

export function baseRecord(overrides: Partial<CertificateRecord> = {}): CertificateRecord {
  return {
    productUpdate: false,
    newVersionId: "BS101-RED-V1",
    primaryProductId: "00812345001012",
    primaryProductIdType: "GTIN",
    additionalIdentifiers: { SKU: "SKU-BS-101-RED" },
    certificateType: "CPC",
    productName: "Wooden Building Set Red",
    tradeBrandName: "BrightBlock",
    manufacturer: { gln: "0812345000006", isNew: false },
    manufactureMonth: "2026-08",
    productionStartDate: "2026-08-01",
    productionEndDate: "2026-08-20",
    labs: [
      {
        type: "ITL",
        cpscLabId: "1099",
        citationCodes: ["4.1", "1303"],
        testReportId: "EFSH26091234-CG-01-R1",
        isComponent: false,
      },
    ],
    lastTestDate: "2026-09-11",
    poc: { type: "Importer" },
    ...overrides,
  };
}

export function approveAll(draft: CertificateUnderReview): CertificateUnderReview {
  return draft.reviews.reduce((d, r) => approveField(d, r.path, IMPORTER, APPROVED_AT), draft);
}

export function signed(
  record: CertificateRecord = baseRecord(),
  draftId = "draft-1",
): SignedOffCertificate {
  const result = signOff(approveAll(startReview(draftId, record, {})), {
    userId: IMPORTER,
    signedAt: APPROVED_AT,
  });
  if (!result.ok) throw new Error(`fixture failed sign-off: ${JSON.stringify(result)}`);
  return result.certificate;
}
