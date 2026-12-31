import { createHash } from "node:crypto";
import {
  type CertificateType,
  FieldProvenanceSchema,
  type LabSnapshot,
  inspectPdfUpload,
  latinTextReport,
} from "@/domain";
import { type LlmSuggestionPort, collectLlmCandidates, loadPdfLayout } from "@/extraction";
import type { StoredDraft, VaultStore } from "@/integrations/supabase";
import { z } from "zod";
import {
  type LoadedPages,
  type ReviewField,
  type ReviewHazard,
  type TicReview,
  buildTicReviewFromPages,
} from "./tic-review";

export type UploadInput = {
  readonly fileName: string;
  readonly size: number;
  readonly bytes: Uint8Array;
  readonly certificateType: CertificateType;
  readonly today: string;
  readonly tenantId: string;
  readonly store: VaultStore;
  readonly llm: LlmSuggestionPort | null;
  readonly labSnapshot: LabSnapshot | null;
};

export type UploadRejectionCode =
  | "EMPTY_FILE"
  | "TOO_LARGE"
  | "NOT_A_PDF"
  | "ENCRYPTED_PDF"
  | "BAD_FILE_NAME"
  | "UNREADABLE_PDF"
  | "NO_TEXT_LAYER"
  | "VAULT_WRITE_FAILED";

export type UploadOutcome =
  | { ok: true; draftId: string; warnings: string[] }
  | { ok: false; code: UploadRejectionCode; message: string };

export function sha256Hex(data: Uint8Array | string): string {
  return createHash("sha256").update(data).digest("hex");
}

async function readPages(bytes: Uint8Array): Promise<LoadedPages | null> {
  try {
    return await loadPdfLayout(bytes);
  } catch {
    return null;
  }
}

async function addLlmSuggestions(
  review: TicReview,
  pages: LoadedPages,
  llm: LlmSuggestionPort,
): Promise<ReviewHazard[]> {
  const missing = [
    ...new Set(
      review.skuReviews.flatMap((s) =>
        s.fields.filter((f) => f.value === "" && f.provenance === null).map((f) => f.path),
      ),
    ),
  ];
  if (missing.length === 0) return [];
  let result: Awaited<ReturnType<typeof collectLlmCandidates>>;
  try {
    result = await collectLlmCandidates(llm, review.documentId, pages, missing);
  } catch {
    return [
      {
        code: "LLM_UNAVAILABLE",
        severity: "INFO",
        message:
          "The optional AI suggestion step failed, so only the deterministic parser was used.",
        page: null,
        quote: null,
      },
    ];
  }
  for (const accepted of result.accepted) {
    for (const sku of review.skuReviews) {
      const field = sku.fields.find((f) => f.path === accepted.field && f.value === "");
      if (!field) continue;
      field.value = accepted.candidate.value;
      field.provenance = {
        kind: "EXTRACTED",
        documentId: review.documentId,
        page: accepted.candidate.page,
        quote: accepted.candidate.quote,
        origin: "LLM",
      };
      field.issues = field.issues.filter((i) => !i.startsWith("Not found in the report"));
    }
  }
  return result.rejected.length === 0
    ? []
    : [
        {
          code: "LLM_SUGGESTIONS_REJECTED",
          severity: "INFO",
          message: `${result.rejected.length} AI suggestion(s) were dropped because their quote was not found word for word on the cited page.`,
          page: null,
          quote: null,
        },
      ];
}

export async function processPdfUpload(input: UploadInput): Promise<UploadOutcome> {
  const check = inspectPdfUpload(input);
  if (!check.ok) return { ok: false, code: check.code, message: check.message };
  const warnings = check.warnings.map((w) => w.message);

  const pages = await readPages(input.bytes);
  if (!pages || pages.length === 0)
    return {
      ok: false,
      code: "UNREADABLE_PDF",
      message: "The PDF could not be opened. It may be damaged; ask the lab for a fresh copy.",
    };
  if (pages.every((p) => p.text.trim() === ""))
    return {
      ok: false,
      code: "NO_TEXT_LAYER",
      message:
        "The PDF has no text layer (it looks like a scanned image), so nothing can be quoted from it. Ask the lab for the digital report.",
    };

  const documentSha256 = sha256Hex(input.bytes);
  const documentId = `upload-${documentSha256.slice(0, 16)}`;
  const review = buildTicReviewFromPages(documentId, pages, {
    certificateType: input.certificateType,
    labSnapshot: input.labSnapshot,
    today: input.today,
  });

  for (const warning of check.warnings)
    review.hazards.push({
      code: warning.code,
      severity: "INFO",
      message: warning.message,
      page: null,
      quote: null,
    });
  const latin = latinTextReport(pages);
  if (!latin.latinOnly) {
    const message = `Pages ${latin.pagesWithNonLatin.join(", ")} contain non-Latin text (for example "${latin.sample}"). CPSC accepts English/Latin characters only, so check every field you file.`;
    warnings.push(message);
    review.hazards.push({
      code: "NON_LATIN_DOCUMENT_TEXT",
      severity: "WARNING",
      message,
      page: latin.pagesWithNonLatin[0] ?? null,
      quote: null,
    });
  }
  if (input.llm) review.hazards.push(...(await addLlmSuggestions(review, pages, input.llm)));

  let stored: StoredDraft;
  try {
    stored = await input.store.saveDraft(input.tenantId, {
      documentName: input.fileName.trim(),
      documentSha256,
      pageCount: review.pageCount,
      certificateType: input.certificateType,
      review,
    });
  } catch {
    return {
      ok: false,
      code: "VAULT_WRITE_FAILED",
      message: "The report was read but could not be saved to your vault. Try again.",
    };
  }
  return { ok: true, draftId: stored.id, warnings };
}

const ReviewFieldSchema = z.object({
  path: z.string().min(1),
  label: z.string(),
  value: z.string(),
  provenance: FieldProvenanceSchema.nullable(),
  issues: z.array(z.string()),
});

const StoredReviewSchema = z
  .object({
    documentId: z.string().min(1),
    pageCount: z.number().int().positive(),
    certificateType: z.enum(["CPC", "GCC"]),
    extraction: z.unknown(),
    skuReviews: z.array(
      z
        .object({
          sku: z.string(),
          fields: z.array(ReviewFieldSchema),
          citations: z.array(z.unknown()),
          labIssues: z.array(z.unknown()),
        })
        .passthrough(),
    ),
    hazards: z.array(
      z.object({
        code: z.string(),
        severity: z.enum(["INFO", "WARNING", "BLOCKER"]),
        message: z.string(),
        page: z.number().int().nullable(),
        quote: z.string().nullable(),
      }),
    ),
  })
  .passthrough();

export function parseStoredReview(value: unknown): TicReview | null {
  const parsed = StoredReviewSchema.safeParse(value);
  return parsed.success ? (parsed.data as unknown as TicReview) : null;
}

export type { ReviewField };
