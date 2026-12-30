import { z } from "zod";
import type { CertificateType } from "./certificate";
import { IsoDateSchema } from "./dates";
import { NON_RECIPROCAL_LAB_PHASE_OUT, OPERATOR_RULES } from "./operator-verified-rules";

export const LabSnapshotEntrySchema = z
  .object({
    cpscLabId: z.string().regex(/^\d{4}$/),
    name: z.string().min(1),
    status: z.enum(["ACCEPTED", "SUSPENDED", "WITHDRAWN"]),
    acceptedCitationCodes: z.array(z.string()).optional(),
    fccProhibitedEntity: z.boolean(),
    nonReciprocalEconomy: z.boolean(),
  })
  .strict();

export const LabSnapshotSchema = z
  .object({
    capturedOn: IsoDateSchema,
    source: z.string().min(1),
    entries: z.array(LabSnapshotEntrySchema),
  })
  .strict();

export type LabSnapshot = z.infer<typeof LabSnapshotSchema>;
export type LabIssue = { code: string; severity: "BLOCKER" | "WARNING" | "INFO"; message: string };

/** 16 CFR Part 1107: a CPC must rest on testing by a CPSC-accepted third-party laboratory. */
export function checkLab(
  cpscLabId: string,
  certificateType: CertificateType,
  citationCodes: readonly string[],
  snapshot: LabSnapshot | null,
  today: string,
): LabIssue[] {
  const issues: LabIssue[] = [];
  if (!/^\d{4}$/.test(cpscLabId)) {
    return [
      {
        code: "LAB_ID_FORMAT",
        severity: "BLOCKER",
        message: `"${cpscLabId}" is not a 4-digit CPSC Lab ID.`,
      },
    ];
  }
  if (snapshot === null) {
    return [
      {
        code: "LAB_UNVERIFIED",
        severity: "WARNING",
        message: `No local CPSC Lab Search snapshot is loaded, so lab ${cpscLabId} is unverified. Load a snapshot before certifying.`,
      },
    ];
  }
  const entry = snapshot.entries.find((e) => e.cpscLabId === cpscLabId);
  if (!entry) {
    return [
      {
        code: "LAB_NOT_IN_SNAPSHOT",
        severity: certificateType === "CPC" ? "BLOCKER" : "WARNING",
        message: `Lab ${cpscLabId} is not in the Lab Search snapshot captured ${snapshot.capturedOn}${certificateType === "CPC" ? "; a CPC requires a CPSC-accepted lab" : ""}.`,
      },
    ];
  }
  if (entry.status !== "ACCEPTED") {
    issues.push({
      code: "LAB_NOT_ACCEPTED",
      severity: certificateType === "CPC" ? "BLOCKER" : "WARNING",
      message: `Lab ${cpscLabId} (${entry.name}) is ${entry.status} in the snapshot.`,
    });
  }
  if (certificateType === "CPC" && entry.acceptedCitationCodes) {
    const missing = citationCodes.filter((c) => !entry.acceptedCitationCodes?.includes(c));
    if (missing.length > 0) {
      issues.push({
        code: "LAB_SCOPE_MISSING",
        severity: "WARNING",
        message: `Lab ${cpscLabId} has no ITL accreditation scope for ${missing.join(", ")} in the snapshot.`,
      });
    }
  }
  if (entry.fccProhibitedEntity) {
    issues.push({
      code: "LAB_FCC_PROHIBITED",
      severity: "WARNING",
      message: OPERATOR_RULES.fccProhibitedLab.text,
    });
  }
  if (entry.nonReciprocalEconomy) {
    issues.push({
      code: "LAB_NON_RECIPROCAL",
      severity: today >= NON_RECIPROCAL_LAB_PHASE_OUT ? "BLOCKER" : "WARNING",
      message: OPERATOR_RULES.nonReciprocalLab.text,
    });
  }
  return issues;
}
