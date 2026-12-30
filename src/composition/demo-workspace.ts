import {
  type CertificateRecord,
  type CertificateVersion,
  CertificateVersionSchema,
  type FtzReadiness,
  type GracePeriod,
  type HandoffResult,
  type ProductFamily,
  type SignedOffCertificate,
  type Sku,
  approveField,
  buildBrokerHandoff,
  editingGracePeriod,
  ftzReadiness,
  listFieldPaths,
  retentionUntil,
  signOff,
  startReview,
} from "@/domain";
import { DEMO_IMPORTER_USER_ID } from "./draft";

const FAMILIES: ProductFamily[] = [
  { id: "fam-blocks", name: "Wooden building sets" },
  { id: "fam-ride", name: "Ride-on toys" },
  { id: "fam-plush", name: "Plush rattles" },
];

const SKUS: Sku[] = [
  { id: "sku-red", familyId: "fam-blocks", sku: "SKU-BS-101-RED", color: "Red" },
  { id: "sku-blu", familyId: "fam-blocks", sku: "SKU-BS-101-BLU", color: "Blue" },
  { id: "sku-ys", familyId: "fam-ride", sku: "YS-204B", color: "Red/Natural" },
  { id: "sku-pr", familyId: "fam-plush", sku: "PR-330" },
];

type DemoSeed = {
  version: Omit<CertificateVersion, "certifiedAt" | "createdOn"> & {
    certifiedHoursAgo: number | null;
  };
  record: Pick<
    CertificateRecord,
    "primaryProductId" | "primaryProductIdType" | "newVersionId" | "productName"
  > &
    Partial<CertificateRecord>;
};

const SEEDS: DemoSeed[] = [
  {
    version: {
      id: "ver-red-1",
      skuId: "sku-red",
      certificateType: "CPC",
      versionId: "BS101-RED-V1",
      registryStatus: "Complete",
      certifiedHoursAgo: 20,
      supersedesVersionId: null,
      certifier: { name: "BrightBlock Imports LLC", certifierId: "Cert_ID.07-a/B" },
      testRecordsPoc: "compliance@brightblock.example",
      ftz: { mode: "WITHDRAWAL", admittedOn: "2026-11-02", plannedWithdrawalOn: "2027-01-15" },
    },
    record: {
      primaryProductId: "00812345001012",
      primaryProductIdType: "GTIN",
      additionalIdentifiers: { SKU: "SKU-BS-101-RED" },
      newVersionId: "BS101-RED-V1",
      productName: "Wooden Building Set Red",
    },
  },
  {
    version: {
      id: "ver-blu-1",
      skuId: "sku-blu",
      certificateType: "CPC",
      versionId: "BS101-BLU-V1",
      registryStatus: "Incomplete",
      certifiedHoursAgo: null,
      supersedesVersionId: null,
      certifier: { name: "BrightBlock Imports LLC", certifierId: "Cert_ID.07-a/B" },
      testRecordsPoc: "compliance@brightblock.example",
      ftz: { mode: "NONE" },
    },
    record: {
      primaryProductId: "00812345001029",
      primaryProductIdType: "GTIN",
      additionalIdentifiers: { SKU: "SKU-BS-101-BLU" },
      newVersionId: "BS101-BLU-V1",
      productName: "Wooden Building Set Blue",
    },
  },
  {
    version: {
      id: "ver-ys-1",
      skuId: "sku-ys",
      certificateType: "CPC",
      versionId: "PO#2026-0441/L3B",
      registryStatus: "Awaiting Certification",
      certifiedHoursAgo: null,
      supersedesVersionId: null,
      certifier: { name: "Yosun Trading (HK) Ltd", certifierId: "TUV-SZ / 2026-09 (Rev. A)" },
      testRecordsPoc: "qa@yosun-trading.example",
      ftz: { mode: "ADMISSION", admittedOn: "2026-12-01" },
    },
    record: {
      primaryProductId: "YS-204B (Red/Nat.)",
      primaryProductIdType: "Model Number",
      newVersionId: "PO#2026-0441/L3B",
      productName: "Balance Bike YS-204B",
    },
  },
  {
    version: {
      id: "ver-pr-2",
      skuId: "sku-pr",
      certificateType: "CPC",
      versionId: "v1.0_RC-2b",
      registryStatus: "Complete",
      certifiedHoursAgo: 24 * 60,
      supersedesVersionId: null,
      certifier: { name: "Softnest Goods Inc", certifierId: "SN-CERT 0042" },
      testRecordsPoc: "records@softnest.example",
      ftz: { mode: "NONE" },
    },
    record: {
      primaryProductId: "Prod #12-b.x",
      primaryProductIdType: "Model Number",
      newVersionId: "v1.0_RC-2b",
      productName: "Plush Rattle Lamb",
    },
  },
];

function hoursBefore(now: string, hours: number): string {
  return new Date(Date.parse(now) - hours * 3_600_000).toISOString();
}

function demoRecord(seed: DemoSeed): CertificateRecord {
  return {
    productUpdate: false,
    additionalIdentifiers: {},
    certificateType: seed.version.certificateType,
    manufacturer: { gln: "0812345000006", isNew: false },
    manufactureMonth: "2026-08",
    labs: [
      {
        type: "ITL",
        cpscLabId: "1099",
        citationCodes: ["4.1"],
        testReportId: "EFSH26091234-CG-01-R1",
        isComponent: false,
      },
    ],
    lastTestDate: "2026-09-11",
    poc: { type: "Importer" },
    ...seed.record,
  };
}

function demoSignedOff(seed: DemoSeed, at: string): SignedOffCertificate {
  const record = demoRecord(seed);
  const draft = listFieldPaths(record).reduce(
    (d, path) => approveField(d, path, DEMO_IMPORTER_USER_ID, at),
    startReview(seed.version.id, record, {}),
  );
  const result = signOff(draft, { userId: DEMO_IMPORTER_USER_ID, signedAt: at });
  if (!result.ok) throw new Error(`Demo certificate ${seed.version.id} failed sign-off.`);
  return result.certificate;
}

export type WorkspaceRow = {
  family: ProductFamily;
  sku: Sku;
  version: CertificateVersion;
  grace: GracePeriod;
  ftz: FtzReadiness;
  retentionUntil: string;
};

function versionsAt(now: string): CertificateVersion[] {
  return SEEDS.map(({ version: { certifiedHoursAgo, ...rest } }) => {
    const certifiedAt = certifiedHoursAgo === null ? null : hoursBefore(now, certifiedHoursAgo);
    return CertificateVersionSchema.parse({
      ...rest,
      certifiedAt,
      createdOn: (certifiedAt ?? now).slice(0, 10),
    });
  });
}

export function demoWorkspace(now: string): WorkspaceRow[] {
  const today = now.slice(0, 10);
  return versionsAt(now).map((version) => {
    const sku = SKUS.find((s) => s.id === version.skuId);
    const family = FAMILIES.find((f) => f.id === sku?.familyId);
    if (!sku || !family) throw new Error(`Demo version ${version.id} has no SKU or family.`);
    return {
      family,
      sku,
      version,
      grace: editingGracePeriod(version.registryStatus, version.certifiedAt, now),
      ftz: ftzReadiness(version, today),
      retentionUntil: retentionUntil(version),
    };
  });
}

export type DemoHandoff = {
  id: string;
  sku: string;
  version: CertificateVersion;
  result: HandoffResult;
};

export function demoHandoffs(now: string): DemoHandoff[] {
  const versions = versionsAt(now);
  return SEEDS.map((seed, i) => {
    const version = versions[i];
    const sku = SKUS.find((s) => s.id === seed.version.skuId);
    if (!version || !sku) throw new Error(`Demo seed ${seed.version.id} is incomplete.`);
    const result = buildBrokerHandoff({
      certificate: demoSignedOff(seed, now),
      certifierId: version.certifier.certifierId,
      registryStatus: version.registryStatus,
      sku: sku.sku,
      ftz: version.ftz,
      createdOn: version.createdOn,
    });
    return { id: version.id, sku: sku.sku, version, result };
  });
}

export function demoHandoff(id: string, now: string): DemoHandoff | null {
  return demoHandoffs(now).find((h) => h.id === id) ?? null;
}
