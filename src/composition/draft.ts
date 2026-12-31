import {
  type CertificateRecord,
  type CertificateUnderReview,
  type FieldProvenance,
  type PrimaryProductIdType,
  PrimaryProductIdTypeSchema,
  type SignedOffCertificate,
  approveField,
  listFieldPaths,
  serializeCsvV3,
  signOff,
  startReview,
} from "@/domain";
import type { ReviewField, SkuReview, TicReview } from "./tic-review";

export const DEMO_IMPORTER_USER_ID = "demo-importer";

export type DraftField = {
  path: string;
  label: string;
  value: string;
  provenance: FieldProvenance;
  issues: string[];
};

export type ReviewDraft = {
  draftId: string;
  sku: string;
  draft: CertificateUnderReview;
  fields: DraftField[];
  importerValueProblems: ImporterValueProblem[];
};

const REVIEW_PATH_TO_RECORD_PATH: Readonly<Record<string, string>> = {
  "manufacturer.name": "manufacturer.details.name",
};

const IMPORTER_DEMO_LABELS: Readonly<Record<string, string>> = {
  productUpdate: "Product Update (Y/N)",
  newVersionId: "New Version ID",
  certificateType: "Certificate Type",
  "manufacturer.alternateId": "Manufacturer Alternate ID",
  "manufacturer.isNew": "Manufacturer Is New?",
  "manufacturer.details.addressLine1": "Manufacturer Address Line 1",
  "manufacturer.details.city": "Manufacturer City",
  "manufacturer.details.country": "Manufacturer Country",
  "manufacturer.details.phone": "Manufacturer Phone",
  "manufacturer.details.email": "Manufacturer Email",
  manufactureMonth: "Manufacture Date (month)",
  "labs.0.type": "Lab 1 Type",
  "labs.0.isComponent": "Lab 1 Is Component?",
  "poc.type": "Point of Contact Type",
};

function fieldValue(fields: readonly ReviewField[], path: string): string {
  return fields.find((f) => f.path === path)?.value ?? "";
}

function primaryIdType(value: string): PrimaryProductIdType {
  const parsed = PrimaryProductIdTypeSchema.safeParse(value);
  return parsed.success ? parsed.data : "Model Number";
}

export type ImporterDefaults = "demo" | "blank";

export type DraftOptions = {
  importerDefaults?: ImporterDefaults;
  importerValues?: Readonly<Record<string, string>>;
};

const DEMO_MANUFACTURER = {
  alternateId: "DEMO-MFR-001",
  addressLine1: "Importer must confirm factory address",
  city: "Dongguan",
  country: "China",
  phone: "+86 769 0000 0000",
  email: "factory-contact@example.com",
} as const;

const BLANK_MANUFACTURER = {
  alternateId: "",
  addressLine1: "",
  city: "",
  country: "",
  phone: "",
  email: "",
} as const;

function recordFor(
  review: TicReview,
  sku: SkuReview,
  defaults: ImporterDefaults,
): CertificateRecord {
  const m = defaults === "demo" ? DEMO_MANUFACTURER : BLANK_MANUFACTURER;
  const f = sku.fields;
  const lastTest = fieldValue(f, "lastTestDate");
  const skuValue = fieldValue(f, "additionalIdentifiers.SKU");
  const color = fieldValue(f, "color");
  const reportId = fieldValue(f, "labs.0.testReportId");
  const versionSeed = (skuValue || fieldValue(f, "primaryProductId") || "PRODUCT").slice(0, 16);
  return {
    productUpdate: false,
    newVersionId: `${versionSeed}-V1`,
    primaryProductId: fieldValue(f, "primaryProductId"),
    primaryProductIdType: primaryIdType(fieldValue(f, "primaryProductIdType")),
    additionalIdentifiers: skuValue ? { SKU: skuValue } : {},
    certificateType: review.certificateType,
    productName: fieldValue(f, "productName"),
    ...(color ? { color } : {}),
    manufacturer: {
      alternateId: m.alternateId,
      isNew: true,
      details: {
        name: fieldValue(f, "manufacturer.name"),
        addressLine1: m.addressLine1,
        city: m.city,
        country: m.country,
        phone: m.phone,
        email: m.email,
      },
    },
    manufactureMonth: lastTest ? lastTest.slice(0, 7) : "",
    labs: [
      {
        type: "ITL",
        cpscLabId: fieldValue(f, "labs.0.cpscLabId"),
        citationCodes: sku.citations
          .filter((c) => c.proposed && c.code !== null)
          .map((c) => c.code ?? ""),
        ...(reportId ? { testReportId: reportId } : {}),
        isComponent: false,
      },
    ],
    lastTestDate: lastTest || null,
    poc: { type: "Importer" },
  };
}

function valueAtPath(record: CertificateRecord, path: string): string {
  let cursor: unknown = record;
  for (const key of path.split(".")) {
    if (cursor === null || typeof cursor !== "object") return "";
    cursor = (cursor as Record<string, unknown>)[key];
  }
  if (cursor === null || cursor === undefined) return "";
  return String(cursor);
}

export type ImporterValueProblem = { path: string; message: string };

function setAtPath(record: CertificateRecord, path: string, raw: string): CertificateRecord {
  const clone = structuredClone(record) as unknown as Record<string, unknown>;
  const keys = path.split(".");
  let cursor: Record<string, unknown> = clone;
  for (const key of keys.slice(0, -1)) cursor = cursor[key] as Record<string, unknown>;
  const last = keys[keys.length - 1] ?? "";
  const current = cursor[last];
  cursor[last] =
    typeof current === "boolean"
      ? raw.trim().toLowerCase() === "true"
      : raw.trim() === "" && current === null
        ? null
        : raw;
  return clone as unknown as CertificateRecord;
}

export function applyImporterValues(
  record: CertificateRecord,
  provenanceByPath: Readonly<Record<string, FieldProvenance>>,
  values: Readonly<Record<string, string>>,
): { record: CertificateRecord; problems: ImporterValueProblem[] } {
  const known = new Set(listFieldPaths(record));
  const problems: ImporterValueProblem[] = [];
  let next = record;
  for (const [path, value] of Object.entries(values)) {
    if (!known.has(path)) {
      problems.push({ path, message: `Unknown field: ${path}` });
      continue;
    }
    if (provenanceByPath[path]?.kind === "EXTRACTED") {
      problems.push({
        path,
        message: `${path} comes from the report with a page and quote; it cannot be edited here.`,
      });
      continue;
    }
    next = setAtPath(next, path, value);
  }
  return { record: next, problems };
}

export function buildReviewDraft(
  review: TicReview,
  skuIndex: number,
  options: DraftOptions = {},
): ReviewDraft | null {
  const sku = review.skuReviews[skuIndex];
  if (!sku) return null;
  const baseRecord = recordFor(review, sku, options.importerDefaults ?? "demo");
  const provenanceByPath: Record<string, FieldProvenance> = {};
  const labelByPath: Record<string, string> = { ...IMPORTER_DEMO_LABELS };
  const issuesByPath: Record<string, string[]> = {};
  for (const field of sku.fields) {
    const path = REVIEW_PATH_TO_RECORD_PATH[field.path] ?? field.path;
    labelByPath[path] = field.label;
    issuesByPath[path] = field.issues;
    if (field.provenance) provenanceByPath[path] = field.provenance;
  }
  sku.citations
    .filter((c) => c.proposed && c.code !== null)
    .forEach((c, i) => {
      const path = `labs.0.citationCodes.${i}`;
      labelByPath[path] = `Lab 1 Citation Code ${i + 1}`;
      provenanceByPath[path] = {
        kind: "EXTRACTED",
        documentId: review.documentId,
        page: c.page,
        quote: c.quote,
        origin: "RULE",
      };
    });
  const applied = applyImporterValues(baseRecord, provenanceByPath, options.importerValues ?? {});
  const record = applied.record;
  for (const problem of applied.problems)
    issuesByPath[problem.path] = [...(issuesByPath[problem.path] ?? []), problem.message];
  const draftId = `${review.documentId}#${skuIndex}`;
  const draft = startReview(draftId, record, provenanceByPath);
  const fields = listFieldPaths(record).map((path) => ({
    path,
    label: labelByPath[path] ?? path,
    value: valueAtPath(record, path),
    provenance: provenanceByPath[path] ?? ({ kind: "IMPORTER_ENTERED" } as const),
    issues: issuesByPath[path] ?? [],
  }));
  return { draftId, sku: sku.sku, draft, fields, importerValueProblems: applied.problems };
}

export type CsvExportOutcome =
  | { ok: true; csv: string; filename: string; warnings: string[] }
  | { ok: false; problems: string[] };

/** 16 CFR Part 1110: the CSV is produced only from a record the importer signed off field by field. */
export function exportCsvV3(
  certificates: readonly SignedOffCertificate[],
  context: { today: string; now: string; filename: string },
): CsvExportOutcome {
  const result = serializeCsvV3(certificates, {
    uploadDate: context.today,
    now: context.now,
    registryStateFor: () => null,
  });
  if (!result.ok)
    return { ok: false, problems: result.issues.map((i) => `${i.code}: ${i.message}`) };
  return {
    ok: true,
    csv: result.csv,
    filename: context.filename,
    warnings: result.issues.map((i) => `${i.code}: ${i.message}`),
  };
}

export function signOffDraft(
  reviewDraft: ReviewDraft,
  approvedPaths: readonly string[],
  importer: { userId: string; at: string },
): { ok: true; certificate: SignedOffCertificate } | { ok: false; problems: string[] } {
  if (reviewDraft.importerValueProblems.length > 0)
    return { ok: false, problems: reviewDraft.importerValueProblems.map((p) => p.message) };
  const known = new Set(reviewDraft.fields.map((f) => f.path));
  const unknown = approvedPaths.filter((p) => !known.has(p));
  if (unknown.length > 0) return { ok: false, problems: unknown.map((p) => `Unknown field: ${p}`) };
  const approved = approvedPaths.reduce(
    (d, path) => approveField(d, path, importer.userId, importer.at),
    reviewDraft.draft,
  );
  const result = signOff(approved, { userId: importer.userId, signedAt: importer.at });
  if (result.ok) return result;
  return {
    ok: false,
    problems: [
      ...result.unapproved.map((p) => `Not approved yet: ${p}`),
      ...result.unreviewed.map((p) => `Not reviewed: ${p}`),
      ...result.invalid.map((i) => `${i.path || "certificate"}: ${i.message}`),
    ],
  };
}
