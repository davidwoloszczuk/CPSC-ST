"use server";

import { type ReviewedCsvResult, exportReviewedCsv } from "@/composition";
import { z } from "zod";

const TargetSchema = z
  .object({
    fixtureId: z.string().min(1).max(40),
    skuIndex: z.number().int().min(0).max(50),
  })
  .strict();

const RequestSchema = z
  .object({
    approvedPaths: z.array(z.string().min(1).max(120)).max(200),
    importerValues: z.record(z.string().max(120), z.string().max(5000)),
  })
  .strict();

export async function exportCsvAction(
  target: unknown,
  request: unknown,
): Promise<ReviewedCsvResult> {
  const t = TargetSchema.safeParse(target);
  const r = RequestSchema.safeParse(request);
  if (!t.success || !r.success) return { ok: false, problems: ["Malformed export request."] };
  if (Object.keys(r.data.importerValues).length > 0)
    return { ok: false, problems: ["Demo fixtures use fixed importer values."] };
  return exportReviewedCsv({
    ...t.data,
    approvedPaths: r.data.approvedPaths,
    now: new Date().toISOString(),
  });
}
