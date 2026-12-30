import { IsoDateSchema } from "./dates";
import {
  OPERATOR_RULES,
  PGA_ESCALATION_STATUSES,
  type RegistryStatus,
} from "./operator-verified-rules";
import type { SignedOffCertificate } from "./sign-off";
import type { FtzStatus } from "./workspace";

export type HandoffInput = {
  certificate: SignedOffCertificate;
  certifierId: string;
  registryStatus: RegistryStatus;
  sku: string;
  ftz: FtzStatus;
  createdOn: string;
};

export type BrokerHandoffSheet = {
  readonly kind: "READ_ONLY_REFERENCE_SHEET";
  readonly pg14CertifierId: string;
  readonly pg02PriProductId: string;
  readonly pg02PrivVersionId: string;
  readonly sku: string;
  readonly certificateType: "CPC" | "GCC";
  readonly ftzFlag: "NONE" | "ADMISSION" | "WITHDRAWAL";
  readonly createdOn: string;
  readonly notices: readonly string[];
};

export type HandoffIssue = {
  severity: "BLOCKER" | "WARNING";
  field: string | null;
  message: string;
};

export type HandoffResult =
  | { ok: true; sheet: BrokerHandoffSheet; issues: HandoffIssue[] }
  | { ok: false; issues: HandoffIssue[] };

export function referenceIdHazards(field: string, value: string): HandoffIssue[] {
  const issues: HandoffIssue[] = [];
  if (value.length === 0) {
    issues.push({ severity: "BLOCKER", field, message: `${field} is empty.` });
    return issues;
  }
  if (value !== value.trim()) {
    issues.push({
      severity: "WARNING",
      field,
      message: `${field} has leading or trailing spaces. They are kept exactly as stored, but stray spaces break CBP/CPSC matching — confirm against the CPSC record.`,
    });
  }
  if (/\s{2,}/.test(value)) {
    issues.push({
      severity: "WARNING",
      field,
      message: `${field} contains consecutive spaces; kept exactly as stored. Confirm they exist in the CPSC record.`,
    });
  }
  return issues;
}

export const HANDOFF_NOTICES: readonly string[] = [
  OPERATOR_RULES.exactCharacters.text,
  OPERATOR_RULES.rejectAsWarning.text,
  OPERATOR_RULES.correctedEntryNoCure.text,
  "This sheet is a read-only reference for the importer's licensed customs broker. It contains no tariff classification and is not an entry, PGA message set, or customs filing.",
];

export function buildBrokerHandoff(input: HandoffInput): HandoffResult {
  const issues: HandoffIssue[] = [];
  if (input.registryStatus !== "Complete") {
    issues.push({
      severity: "BLOCKER",
      field: "registryStatus",
      message: `Certificate status is "${input.registryStatus}". ${OPERATOR_RULES.referencedProductNotFound.text}`,
    });
  }
  if (!IsoDateSchema.safeParse(input.createdOn).success) {
    issues.push({
      severity: "BLOCKER",
      field: "createdOn",
      message: "Creation date must be YYYY-MM-DD.",
    });
  }
  const record = input.certificate.record;
  issues.push(
    ...referenceIdHazards("PG14 Certifier ID", input.certifierId),
    ...referenceIdHazards("PG02 PRI Product ID", record.primaryProductId),
    ...referenceIdHazards("PG02 PRIV Version ID", record.newVersionId),
  );
  if (issues.some((i) => i.severity === "BLOCKER")) return { ok: false, issues };
  return {
    ok: true,
    issues,
    sheet: {
      kind: "READ_ONLY_REFERENCE_SHEET",
      pg14CertifierId: input.certifierId,
      pg02PriProductId: record.primaryProductId,
      pg02PrivVersionId: record.newVersionId,
      sku: input.sku,
      certificateType: record.certificateType,
      ftzFlag: input.ftz.mode,
      createdOn: input.createdOn,
      notices: HANDOFF_NOTICES,
    },
  };
}

export type PgaDisposition = { status: string; receivedAt: string };

/** Operator-verified (CPSC support ticket 2026-12-28): Reject is a warning unless escalated. */
export function effectivePgaStatus(history: readonly PgaDisposition[]): {
  status: string | null;
  warnings: string[];
} {
  const sorted = [...history].sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
  let status: string | null = null;
  const warnings: string[] = [];
  for (const d of sorted) {
    const escalated = (PGA_ESCALATION_STATUSES as readonly string[]).includes(d.status);
    if (/reject/i.test(d.status) && !escalated && status === "May Proceed") {
      warnings.push(
        `"${d.status}" received ${d.receivedAt} is treated as a warning; prior "May Proceed" stands. ${OPERATOR_RULES.correctedEntryNoCure.text}`,
      );
      continue;
    }
    status = d.status;
  }
  return { status, warnings };
}
