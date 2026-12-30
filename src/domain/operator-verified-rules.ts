/**
 * Operator-verified rules: supplied by the product owner from CPSC support tickets and live portal
 * checks. They are NOT present in docs/cpsc-ground-truth PDFs, so each carries its own source label.
 */

export type OperatorSource =
  | "CPSC support ticket (operator-verified 2026-12-28)"
  | "CPSC support ticket #26404 (operator-verified 2026-12-29)"
  | "Product brief (operator-supplied)";

export type OperatorRule = {
  readonly id: string;
  readonly text: string;
  readonly source: OperatorSource;
};

const TICKET_1228: OperatorSource = "CPSC support ticket (operator-verified 2026-12-28)";
const BRIEF: OperatorSource = "Product brief (operator-supplied)";

export const EFILING_MANDATORY_SINCE = "2026-07-08";
export const FTZ_READINESS_DATE = "2027-01-08";
export const NON_RECIPROCAL_LAB_PHASE_OUT = "2028-11-30";

export const REGISTRY_STATUSES = ["Complete", "Incomplete", "Awaiting Certification"] as const;
export type RegistryStatus = (typeof REGISTRY_STATUSES)[number];

export const PGA_ESCALATION_STATUSES = [
  "Intensive Exam",
  "Intensive Exam with Documents Required",
  "Hold Intact",
  "Hold Intact with Documents Review",
] as const;

export const OPERATOR_RULES = {
  referencedProductNotFound: {
    id: "referencedProductNotFound",
    text: 'To prevent "The Referenced Product was not found", only hand off Reference IDs for certificates whose CPSC status is "Complete". Certificates that are "Incomplete" or "Awaiting Certification" are blocked.',
    source: TICKET_1228,
  },
  exactCharacters: {
    id: "exactCharacters",
    text: "Certifier ID, Product ID, and Version ID are copied exactly as stored. CBP/CPSC matching is case-insensitive, so case differences still match, but stray spaces, punctuation, or other characters break the match.",
    source: TICKET_1228,
  },
  rejectAsWarning: {
    id: "rejectAsWarning",
    text: `CPSC PGA Reject messages are currently treated as warnings and do not overwrite a prior "May Proceed", except when escalated to ${PGA_ESCALATION_STATUSES.map((s) => `"${s}"`).join(", ")}.`,
    source: TICKET_1228,
  },
  correctedEntryNoCure: {
    id: "correctedEntryNoCure",
    text: "Filing a corrected entry update later does NOT retroactively negate a violation for missing or incomplete data at the time of entry.",
    source: TICKET_1228,
  },
  ftzReadiness: {
    id: "ftzReadiness",
    text: "Foreign Trade Zone goods exiting the zone on or after January 8, 2027 (weekly entries and Type 06 withdrawals, including pre-existing zone inventory) are in eFiling readiness scope: confirm a Complete certificate and its Reference IDs exist before your licensed broker files the entry or withdrawal.",
    source: BRIEF,
  },
  fccProhibitedLab: {
    id: "fccProhibitedLab",
    text: "Lab is flagged in your Lab Search snapshot as a prohibited entity under the September 2025 FCC rule named in the product brief. Confirm acceptability before relying on its reports.",
    source: BRIEF,
  },
  nonReciprocalLab: {
    id: "nonReciprocalLab",
    text: `Lab is located in a non-reciprocal economy; acceptance of such labs is phased out on ${NON_RECIPROCAL_LAB_PHASE_OUT} (91 FR 86069, per the product brief). Plan retesting at another CPSC-accepted lab.`,
    source: BRIEF,
  },
  mandatoryEfiling: {
    id: "mandatoryEfiling",
    text: "Mandatory CPSC eFiling of certificates for regulated products applies to entries since July 8, 2026.",
    source: BRIEF,
  },
} as const satisfies Record<string, OperatorRule>;
