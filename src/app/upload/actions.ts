"use server";

import { MAX_PDF_UPLOAD_BYTES, openVaultSession, uploadPdfForSession } from "@/composition";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requestCookies } from "../_lib/request-cookies";

export type UploadState = { message: string };

const CertificateTypeSchema = z.enum(["CPC", "GCC"]);

export async function uploadPdfAction(
  _previous: UploadState,
  form: FormData,
): Promise<UploadState> {
  const file = form.get("file");
  const certificateType = CertificateTypeSchema.safeParse(form.get("certificateType"));
  if (!(file instanceof File) || file.size === 0)
    return { message: "Choose one PDF file to upload." };
  if (!certificateType.success) return { message: "Choose CPC or GCC." };
  if (file.size > MAX_PDF_UPLOAD_BYTES)
    return {
      message: `The file is larger than ${MAX_PDF_UPLOAD_BYTES / (1024 * 1024)} MB. Upload one lab report at a time.`,
    };
  const session = await openVaultSession(requestCookies());
  const outcome = await uploadPdfForSession(
    session,
    {
      fileName: file.name,
      size: file.size,
      bytes: new Uint8Array(await file.arrayBuffer()),
      certificateType: certificateType.data,
    },
    new Date().toISOString().slice(0, 10),
  );
  if (!outcome.ok) return { message: outcome.message };
  redirect(`/upload/${outcome.draftId}`);
}
