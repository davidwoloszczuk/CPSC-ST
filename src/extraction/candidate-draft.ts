import { z } from "zod";

/**
 * Untrusted extraction output from supplier lab reports, invoices, or packing lists.
 * Human review is mandatory before promoting into CPSC Product Registry drafts (16 CFR Part 1110).
 */
export const ExtractionSourceTypeSchema = z.enum(["LAB_REPORT_PDF", "INVOICE_PDF", "PACKING_LIST"]);

export const ExtractedFieldCandidateSchema = z
  .object({
    fieldName: z.string().trim().min(1),
    extractedValue: z.string(),
    confidence: z.number().min(0).max(1),
    sourcePage: z.number().int().positive(),
    requiresHumanReview: z.literal(true),
  })
  .strict();

export const ExtractionResultSchema = z
  .object({
    documentId: z.string().trim().min(1),
    sourceType: ExtractionSourceTypeSchema,
    candidates: z.array(ExtractedFieldCandidateSchema),
    doCertify: z.literal(false),
  })
  .strict();

export type ExtractionResult = z.infer<typeof ExtractionResultSchema>;

export function createEmptyExtractionResult(
  documentId: string,
  sourceType: z.infer<typeof ExtractionSourceTypeSchema>,
): ExtractionResult {
  return ExtractionResultSchema.parse({
    documentId,
    sourceType,
    candidates: [],
    doCertify: false,
  });
}
