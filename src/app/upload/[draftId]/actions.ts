"use server";

import { type UploadedExportResult, exportUploadedDraft, openVaultSession } from "@/composition";
import { z } from "zod";
import { requestCookies } from "../../_lib/request-cookies";

const TargetSchema = z
  .object({ draftId: z.string().uuid(), skuIndex: z.number().int().min(0).max(50) })
  .strict();

const RequestSchema = z
  .object({
    approvedPaths: z.array(z.string().min(1).max(120)).max(200),
    importerValues: z.record(z.string().max(120), z.string().max(5000)),
  })
  .strict();

export async function exportDraftAction(
  target: unknown,
  request: unknown,
): Promise<UploadedExportResult> {
  const t = TargetSchema.safeParse(target);
  const r = RequestSchema.safeParse(request);
  if (!t.success || !r.success) return { ok: false, problems: ["Malformed export request."] };
  const session = await openVaultSession(requestCookies());
  return exportUploadedDraft({
    session,
    draftId: t.data.draftId,
    skuIndex: t.data.skuIndex,
    approvedPaths: r.data.approvedPaths,
    importerValues: r.data.importerValues,
    now: new Date().toISOString(),
  });
}
