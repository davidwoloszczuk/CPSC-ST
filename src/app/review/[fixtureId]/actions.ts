"use server";

import { type ReviewedCsvResult, exportReviewedCsv } from "@/composition";
import { z } from "zod";

const ExportRequestSchema = z
  .object({
    fixtureId: z.string().min(1).max(40),
    skuIndex: z.number().int().min(0).max(50),
    approvedPaths: z.array(z.string().min(1).max(120)).max(200),
  })
  .strict();

export async function exportCsvAction(input: unknown): Promise<ReviewedCsvResult> {
  const parsed = ExportRequestSchema.safeParse(input);
  if (!parsed.success) return { ok: false, problems: ["Malformed export request."] };
  return exportReviewedCsv({ ...parsed.data, now: new Date().toISOString() });
}
