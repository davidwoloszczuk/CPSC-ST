import { z } from "zod";

/**
 * 16 CFR Part 1110 certificate draft schema for importer-owned data preparation.
 * Human certification is never defaulted on; doCertify is locked to false at draft stage.
 */
export const CertificateTypeSchema = z.enum(["CPC", "GCC"]);
export type CertificateType = z.infer<typeof CertificateTypeSchema>;

export const PrimaryProductIdTypeSchema = z.enum([
  "GTIN",
  "UPC",
  "SKU",
  "MODEL_NUMBER",
  "SERIAL_NUMBER",
  "REGISTERED_NUMBER",
  "ALTERNATE_ID",
]);

export const IsoDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD (16 CFR Part 1110).");

export const CertificateDraftSchema = z
  .object({
    primaryProductId: z
      .string()
      .min(1)
      .max(19)
      .refine((v) => v.trim().length >= 1, "primaryProductId cannot be blank."),
    primaryProductIdType: PrimaryProductIdTypeSchema,
    certificateType: CertificateTypeSchema,
    productName: z.string().trim().min(1).max(200),
    manufacturerId: z.string().trim().min(1).max(50),
    manufactureDate: IsoDateSchema,
    lastTestDate: IsoDateSchema,
    citationCodes: z.array(z.string().trim().min(1)).min(1),
    recordsContactEmail: z.string().email(),
    doCertify: z.literal(false),
  })
  .strict()
  .superRefine((draft, ctx) => {
    if (draft.lastTestDate < draft.manufactureDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["lastTestDate"],
        message: "lastTestDate cannot precede manufactureDate (16 CFR Part 1110).",
      });
    }
  });

export type CertificateDraft = z.infer<typeof CertificateDraftSchema>;

/**
 * Computes the minimum 5-year retention cutoff date under 16 CFR § 1110.17.
 */
export function computeFiveYearRetentionUntil(entryDateIso: string): string {
  const parsed = IsoDateSchema.parse(entryDateIso);
  const [yearStr, monthStr, dayStr] = parsed.split("-");
  const year = Number(yearStr);
  const targetYear = year + 5;
  if (monthStr === "02" && dayStr === "29" && !isLeapYear(targetYear)) {
    return `${targetYear}-02-28`;
  }
  return `${targetYear}-${monthStr}-${dayStr}`;
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}
