import { z } from "zod";
import {
  type CertificateRecord,
  type CertificateWarning,
  type ValidationIssue,
  validateCertificate,
} from "./certificate";
import { IsoDateTimeSchema } from "./dates";

export const FieldProvenanceSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("EXTRACTED"),
      documentId: z.string().min(1),
      page: z.number().int().positive(),
      quote: z.string().min(1),
      origin: z.enum(["RULE", "LLM"]),
    })
    .strict(),
  z.object({ kind: z.literal("IMPORTER_ENTERED") }).strict(),
]);
export type FieldProvenance = z.infer<typeof FieldProvenanceSchema>;

export const FieldReviewSchema = z
  .object({
    path: z.string().min(1),
    provenance: FieldProvenanceSchema,
    approvedBy: z.string().min(1).nullable(),
    approvedAt: IsoDateTimeSchema.nullable(),
  })
  .strict();
export type FieldReview = z.infer<typeof FieldReviewSchema>;

export type CertificateUnderReview = {
  readonly draftId: string;
  readonly record: CertificateRecord;
  readonly reviews: readonly FieldReview[];
};

const signedOffBrand: unique symbol = Symbol("SignedOffCertificate");

/** 16 CFR Part 1110: only an importer-approved record may leave the workspace. */
export type SignedOffCertificate = {
  readonly draftId: string;
  readonly record: CertificateRecord;
  readonly signedOffBy: string;
  readonly signedOffAt: string;
  readonly approvedPaths: readonly string[];
  readonly warnings: readonly CertificateWarning[];
  readonly [signedOffBrand]: true;
};

export function isSignedOffCertificate(value: unknown): value is SignedOffCertificate {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as Record<symbol, unknown>)[signedOffBrand] === true
  );
}

export function listFieldPaths(value: unknown, prefix = ""): string[] {
  if (value === undefined) return [];
  if (value === null || typeof value !== "object") return prefix ? [prefix] : [];
  const entries = Array.isArray(value)
    ? value.map((v, i) => [String(i), v] as const)
    : Object.entries(value as Record<string, unknown>);
  return entries.flatMap(([key, child]) =>
    listFieldPaths(child, prefix ? `${prefix}.${key}` : key),
  );
}

export function startReview(
  draftId: string,
  record: CertificateRecord,
  provenanceByPath: Readonly<Record<string, FieldProvenance>>,
): CertificateUnderReview {
  return {
    draftId,
    record,
    reviews: listFieldPaths(record).map((path) => ({
      path,
      provenance: provenanceByPath[path] ?? { kind: "IMPORTER_ENTERED" },
      approvedBy: null,
      approvedAt: null,
    })),
  };
}

export function approveField(
  draft: CertificateUnderReview,
  path: string,
  importerUserId: string,
  approvedAt: string,
): CertificateUnderReview {
  if (!importerUserId.trim()) throw new Error("Approval requires an importer user id.");
  IsoDateTimeSchema.parse(approvedAt);
  if (!draft.reviews.some((r) => r.path === path)) {
    throw new Error(`No reviewable field "${path}" in draft ${draft.draftId}.`);
  }
  return {
    ...draft,
    reviews: draft.reviews.map((r) =>
      r.path === path ? { ...r, approvedBy: importerUserId, approvedAt } : r,
    ),
  };
}

export type SignOffResult =
  | { ok: true; certificate: SignedOffCertificate }
  | {
      ok: false;
      unapproved: string[];
      unreviewed: string[];
      invalid: ValidationIssue[];
    };

export function signOff(
  draft: CertificateUnderReview,
  importer: { userId: string; signedAt: string },
): SignOffResult {
  const validation = validateCertificate(draft.record);
  const paths = listFieldPaths(draft.record);
  const reviewByPath = new Map(draft.reviews.map((r) => [r.path, r]));
  const unreviewed = paths.filter((p) => !reviewByPath.has(p));
  const unapproved = paths.filter((p) => {
    const review = reviewByPath.get(p);
    return review !== undefined && (review.approvedBy === null || review.approvedAt === null);
  });
  const invalid = validation.ok ? [] : validation.issues;
  if (!importer.userId.trim() || !IsoDateTimeSchema.safeParse(importer.signedAt).success) {
    invalid.push({ path: "", message: "Sign-off requires an importer user id and ISO timestamp." });
  }
  if (!validation.ok || unreviewed.length > 0 || unapproved.length > 0 || invalid.length > 0) {
    return { ok: false, unapproved, unreviewed, invalid };
  }
  const certificate: SignedOffCertificate = {
    draftId: draft.draftId,
    record: validation.record,
    signedOffBy: importer.userId,
    signedOffAt: importer.signedAt,
    approvedPaths: paths,
    warnings: validation.warnings,
    [signedOffBrand]: true,
  };
  return { ok: true, certificate };
}
