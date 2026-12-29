import { z } from "zod";

/**
 * Draft payload contract aligned with CPSC eFiling Product Registry API Specifications V4
 * and CSV Upload User Guide V3. Does not submit directly to CBP ACE/ABI.
 */
export const CpscRegistryDraftPayloadSchema = z
  .object({
    primaryProductId: z.string().trim().min(1).max(19),
    certificateType: z.enum(["CPC", "GCC"]),
    productName: z.string().trim().min(1).max(200),
    manufacturerId: z.string().trim().min(1).max(50),
    citationCodes: z.array(z.string().trim().min(1)).min(1),
    doCertify: z.literal(false),
  })
  .strict();

export type CpscRegistryDraftPayload = z.infer<typeof CpscRegistryDraftPayloadSchema>;

export const CPSC_CSV_V3_REQUIRED_HEADERS = [
  "Product Update",
  "New Version ID",
  "Primary Product ID",
  "Primary Product ID Type",
  "Certificate Type",
  "Product Name (Model)",
  "Manufacturer GLN",
  "Manufacture Date",
  "Lab 1 Type",
  "Lab 1 Citation Codes",
  "Last Test Date",
  "Point of Contact (POC) for Test Result Records",
] as const;

export function buildRegistryDraftPayload(
  input: Omit<CpscRegistryDraftPayload, "doCertify">,
): CpscRegistryDraftPayload {
  return CpscRegistryDraftPayloadSchema.parse({
    ...input,
    doCertify: false,
  });
}
