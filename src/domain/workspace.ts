import { z } from "zod";
import { CertificateTypeSchema, computeFiveYearRetentionUntil } from "./certificate";
import { IsoDateSchema, IsoDateTimeSchema, addHours, hoursBetween } from "./dates";
import {
  FTZ_READINESS_DATE,
  OPERATOR_RULES,
  REGISTRY_STATUSES,
  type RegistryStatus,
} from "./operator-verified-rules";

export const FtzStatusSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("NONE") }).strict(),
  z.object({ mode: z.literal("ADMISSION"), admittedOn: IsoDateSchema }).strict(),
  z
    .object({
      mode: z.literal("WITHDRAWAL"),
      admittedOn: IsoDateSchema,
      plannedWithdrawalOn: IsoDateSchema,
    })
    .strict(),
]);
export type FtzStatus = z.infer<typeof FtzStatusSchema>;

export const ProductFamilySchema = z
  .object({ id: z.string().min(1), name: z.string().min(1) })
  .strict();
export const SkuSchema = z
  .object({
    id: z.string().min(1),
    familyId: z.string().min(1),
    sku: z.string().min(1),
    color: z.string().optional(),
  })
  .strict();

export const CertificateVersionSchema = z
  .object({
    id: z.string().min(1),
    skuId: z.string().min(1),
    certificateType: CertificateTypeSchema,
    versionId: z.string().min(1),
    registryStatus: z.enum(REGISTRY_STATUSES),
    certifiedAt: IsoDateTimeSchema.nullable(),
    createdOn: IsoDateSchema,
    supersedesVersionId: z.string().nullable(),
    certifier: z.object({ name: z.string().min(1), certifierId: z.string() }).strict(),
    testRecordsPoc: z.string().min(1),
    ftz: FtzStatusSchema,
  })
  .strict();

export type ProductFamily = z.infer<typeof ProductFamilySchema>;
export type Sku = z.infer<typeof SkuSchema>;
export type CertificateVersion = z.infer<typeof CertificateVersionSchema>;

export type GracePeriod = { active: boolean; endsAt: string | null; hoursRemaining: number };

const GRACE_HOURS = 48;

/** CSV Upload Guide V3 (CPSC): a Complete certificate stays editable for 48 hours after certification. */
export function editingGracePeriod(
  status: RegistryStatus,
  certifiedAt: string | null,
  now: string,
): GracePeriod {
  if (status !== "Complete" || certifiedAt === null) {
    return { active: false, endsAt: null, hoursRemaining: 0 };
  }
  const elapsed = hoursBetween(certifiedAt, now);
  const remaining = Math.max(0, GRACE_HOURS - elapsed);
  return {
    active: elapsed >= 0 && remaining > 0,
    endsAt: addHours(certifiedAt, GRACE_HOURS),
    hoursRemaining: remaining,
  };
}

export type CsvUploadIntent =
  | { kind: "NEW_CERTIFICATE" }
  | { kind: "DATA_UPDATE"; currentVersionId: string; newVersionId: string }
  | { kind: "NEW_VERSION"; currentVersionId: string; newVersionId: string };

export type IntentCheck = {
  allowed: boolean;
  severity: "OK" | "WARNING" | "BLOCKER";
  message: string;
};

export function checkCsvUploadIntent(
  intent: CsvUploadIntent,
  status: RegistryStatus | null,
  certifiedAt: string | null,
  now: string,
): IntentCheck {
  if (intent.kind === "NEW_CERTIFICATE")
    return { allowed: true, severity: "OK", message: "New certificate." };
  if (status === null) {
    return {
      allowed: false,
      severity: "BLOCKER",
      message: `Current Version ID ${intent.currentVersionId} has no known registry status; refresh from CPSC before updating.`,
    };
  }
  const grace = editingGracePeriod(status, certifiedAt, now);
  if (intent.kind === "NEW_VERSION") {
    if (status !== "Complete") {
      return {
        allowed: false,
        severity: "BLOCKER",
        message: `A new version needs the existing certificate in "Complete" status; "${status}" uploads are treated as updates to the current certificate (CSV Guide V3).`,
      };
    }
    if (grace.active) {
      return {
        allowed: false,
        severity: "BLOCKER",
        message: `Certificate is inside its 48-hour editing grace period (ends ${grace.endsAt}); CPSC treats a CSV upload now as a data update, not a new Version ID (CSV Guide V3).`,
      };
    }
    return { allowed: true, severity: "OK", message: "New version allowed." };
  }
  const editable = status === "Awaiting Certification" || status === "Incomplete" || grace.active;
  if (!editable) {
    return {
      allowed: false,
      severity: "BLOCKER",
      message:
        "Complete certificates outside the 48-hour grace period cannot be edited; create a new version instead.",
    };
  }
  return {
    allowed: true,
    severity: grace.active ? "WARNING" : "OK",
    message: grace.active
      ? `Editing inside the 48-hour grace period (ends ${grace.endsAt}).`
      : "Data update allowed.",
  };
}

export type FtzReadiness = {
  level: "NOT_APPLICABLE" | "READY" | "ACTION_REQUIRED";
  preExistingZoneStock: boolean;
  messages: string[];
};

export function ftzReadiness(version: CertificateVersion, today: string): FtzReadiness {
  IsoDateSchema.parse(today);
  if (version.ftz.mode === "NONE") {
    return { level: "NOT_APPLICABLE", preExistingZoneStock: false, messages: [] };
  }
  const preExistingZoneStock = version.ftz.admittedOn < FTZ_READINESS_DATE;
  const exitsInScope =
    version.ftz.mode === "WITHDRAWAL"
      ? version.ftz.plannedWithdrawalOn >= FTZ_READINESS_DATE
      : true;
  const messages: string[] = [];
  if (exitsInScope) messages.push(OPERATOR_RULES.ftzReadiness.text);
  if (preExistingZoneStock) {
    messages.push(
      `Admitted ${version.ftz.admittedOn}, before ${FTZ_READINESS_DATE}: pre-existing zone stock still needs a Complete certificate when it exits.`,
    );
  }
  if (!exitsInScope) return { level: "NOT_APPLICABLE", preExistingZoneStock, messages };
  if (version.registryStatus !== "Complete") {
    messages.push(`Certificate status is "${version.registryStatus}" — not ready for zone exit.`);
    return { level: "ACTION_REQUIRED", preExistingZoneStock, messages };
  }
  return { level: "READY", preExistingZoneStock, messages };
}

export function retentionUntil(version: CertificateVersion): string {
  return computeFiveYearRetentionUntil(version.createdOn);
}
