import { z } from "zod";
import { checkCitationCodes, checkExclusionCodes } from "./citations";
import { IsoDateSchema, IsoMonthSchema, addYearsClamped } from "./dates";
import {
  CSV_V3_LENGTH_LIMITS,
  CSV_V3_LOT_ASSIGNED_BY,
  CSV_V3_POC_TYPES,
  CSV_V3_PRIMARY_PRODUCT_ID_TYPES,
} from "./ground-truth";
import { describeNonLatin, isLatinOnly } from "./text-hygiene";

function limit(header: string): number {
  const value = CSV_V3_LENGTH_LIMITS[header];
  if (value === undefined) throw new Error(`No ground-truth length limit for "${header}"`);
  return value;
}

export function latinText(header: string) {
  return z
    .string()
    .max(limit(header), `${header} exceeds the CPSC CSV V3 limit of ${limit(header)} characters.`)
    .superRefine((value, ctx) => {
      if (!isLatinOnly(value)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${header} contains non-Latin characters rejected by CPSC upload: ${describeNonLatin(value)}.`,
        });
      }
    });
}

function requiredLatin(header: string) {
  return latinText(header).refine((v) => v.trim().length > 0, `${header} is required.`);
}

export const CertificateTypeSchema = z.enum(["CPC", "GCC"]);
export type CertificateType = z.infer<typeof CertificateTypeSchema>;

export const PrimaryProductIdTypeSchema = z.enum(CSV_V3_PRIMARY_PRODUCT_ID_TYPES);
export type PrimaryProductIdType = z.infer<typeof PrimaryProductIdTypeSchema>;

export const PartyDetailsSchema = z
  .object({
    name: requiredLatin("Manufacturer Name"),
    addressLine1: requiredLatin("Manufacturer Address Line 1"),
    addressLine2: latinText("Manufacturer Address Line 2").optional(),
    aptSuite: latinText("Manufacturer Apt/Suite Number").optional(),
    city: requiredLatin("Manufacturer City"),
    stateProvince: latinText("Manufacturer State/Province").optional(),
    country: requiredLatin("Manufacturer Country"),
    postalCode: latinText("Manufacturer Zip/Postal Code").optional(),
    phone: requiredLatin("Manufacturer Phone"),
    email: latinText("Manufacturer Email").pipe(z.string().email()),
  })
  .strict();
export type PartyDetails = z.infer<typeof PartyDetailsSchema>;

const TradePartyBase = z
  .object({
    gln: latinText("Manufacturer GLN").optional(),
    alternateId: latinText("Manufacturer Alternate ID").optional(),
    isNew: z.boolean(),
    details: PartyDetailsSchema.optional(),
  })
  .strict();

function refineTradeParty(
  party: {
    gln?: string | undefined;
    alternateId?: string | undefined;
    isNew: boolean;
    details?: unknown;
  },
  ctx: z.RefinementCtx,
): void {
  if (!party.gln?.trim() && !party.alternateId?.trim()) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message:
        "A trade party needs a GLN or an Alternate ID (CSV Guide V3, Trade Party Management).",
    });
  }
  if (party.isNew && !party.details) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["details"],
      message: "A new trade party (Is New? = Y) must include name, address, and contact details.",
    });
  }
}

export const TradePartyRefSchema = TradePartyBase.superRefine(refineTradeParty);
export type TradePartyRef = z.infer<typeof TradePartyRefSchema>;

const SmallBatchIdSchema = z.string().superRefine((value, ctx) => {
  if (!isLatinOnly(value)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Small Batch Manufacturer CPSC ID contains non-Latin characters: ${describeNonLatin(value)}.`,
    });
  }
});

const ManufacturerSchema = TradePartyBase.extend({ smallBatchId: SmallBatchIdSchema.optional() })
  .strict()
  .superRefine(refineTradeParty);

const TestDocumentFields = {
  citationCodes: z
    .array(z.string().min(1))
    .min(1, "A testing lab needs at least one citation code."),
  testReportId: latinText("Lab {#} Test Report ID").optional(),
  testUrl: latinText("Lab {#} Test URL").optional(),
  testReportAccessKey: latinText("Lab {#} Test Report Access Key").optional(),
  isComponent: z.boolean(),
  componentDescription: latinText("Lab {#} Component Description").optional(),
};

export const ItlLabSchema = z
  .object({
    type: z.literal("ITL"),
    cpscLabId: z.string().regex(/^\d{4}$/, "An ITL is referenced only by its 4-digit CPSC Lab ID."),
    ...TestDocumentFields,
  })
  .strict();

export const NonItlLabSchema = z
  .object({ type: z.literal("LAB"), party: TradePartyRefSchema, ...TestDocumentFields })
  .strict();

export const ExclusionLabSchema = z
  .object({
    type: z.literal("NOL"),
    exclusionCodes: z
      .array(z.string().min(1))
      .min(1, "A NOL entry needs at least one testing exclusion code."),
  })
  .strict();

export const LabEntrySchema = z.discriminatedUnion("type", [
  ItlLabSchema,
  NonItlLabSchema,
  ExclusionLabSchema,
]);
export type LabEntry = z.infer<typeof LabEntrySchema>;
export type TestingLab = Extract<LabEntry, { type: "ITL" | "LAB" }>;

export const PocSchema = z
  .object({ type: z.enum(CSV_V3_POC_TYPES), party: TradePartyRefSchema.optional() })
  .strict()
  .superRefine((poc, ctx) => {
    if (poc.type === "Other" && !poc.party) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'A Point of Contact of type "Other" needs a GLN or Alternate ID (and details if new).',
      });
    }
    if (poc.type !== "Other" && poc.party) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Only a Point of Contact of type "Other" carries name/address data.',
      });
    }
  });

const AdditionalIdentifiersSchema = z
  .object({
    GTIN: latinText("GTIN").optional(),
    UPC: latinText("UPC").optional(),
    SKU: latinText("SKU").optional(),
    "Model Number": latinText("Model Number").optional(),
    "Serial Number": latinText("Serial Number").optional(),
    "Registered Number": latinText("Registered Number").optional(),
    "Alternate Identifier": latinText("Alternate Identifier").optional(),
  })
  .strict();

export const CertificateRecordSchema = z
  .object({
    productUpdate: z.boolean(),
    currentVersionId: latinText("Current Version ID").optional(),
    newVersionId: requiredLatin("New Version ID"),
    primaryProductId: requiredLatin("Primary Product ID"),
    primaryProductIdType: PrimaryProductIdTypeSchema,
    additionalIdentifiers: AdditionalIdentifiersSchema,
    certificateType: CertificateTypeSchema,
    productName: requiredLatin("Product Name (Model)"),
    tradeBrandName: latinText("Trade/Brand Name").optional(),
    description: latinText("Product/Model Description").optional(),
    color: latinText("Product/Model Color").optional(),
    style: latinText("Product/Model Style").optional(),
    manufacturer: ManufacturerSchema,
    manufactureMonth: IsoMonthSchema,
    productionStartDate: IsoDateSchema.optional(),
    productionEndDate: IsoDateSchema.optional(),
    lotNumber: latinText("Lot Number").optional(),
    lotNumberAssignedBy: z.enum(CSV_V3_LOT_ASSIGNED_BY).optional(),
    labs: z.array(LabEntrySchema).min(1, "A valid certificate requires at least one lab entry."),
    lastTestDate: IsoDateSchema.nullable(),
    poc: PocSchema,
  })
  .strict()
  .superRefine((record, ctx) => {
    if (record.productUpdate && !record.currentVersionId?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["currentVersionId"],
        message: 'Current Version ID is required when "Product Update" is Y.',
      });
    }
    if (Boolean(record.lotNumber) !== Boolean(record.lotNumberAssignedBy)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["lotNumber"],
        message: "Lot Number and Lot Number Assigned By must be provided together.",
      });
    }
    if (
      record.productionStartDate &&
      record.productionEndDate &&
      record.productionEndDate < record.productionStartDate
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["productionEndDate"],
        message: "Production End Date cannot precede Production Start Date.",
      });
    }
    if (record.additionalIdentifiers[record.primaryProductIdType]) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["additionalIdentifiers", record.primaryProductIdType],
        message: `Do not duplicate the primary identifier type (${record.primaryProductIdType}) in the optional identifier columns.`,
      });
    }
    const testingLabs = record.labs.filter((l): l is TestingLab => l.type !== "NOL");
    if (testingLabs.length > 0 && record.lastTestDate === null) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["lastTestDate"],
        message: "Last Test Date is required when the certificate references testing.",
      });
    }
    const seenItl = new Set<string>();
    record.labs.forEach((lab, i) => {
      if (lab.type === "ITL" && !lab.isComponent) {
        if (seenItl.has(lab.cpscLabId)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["labs", i, "cpscLabId"],
            message: `ITL ${lab.cpscLabId} is listed twice; list each lab once per certificate unless it is a component test.`,
          });
        }
        seenItl.add(lab.cpscLabId);
      }
      if (lab.type !== "NOL" && lab.componentDescription && !lab.isComponent) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["labs", i, "componentDescription"],
          message: 'Component Description is only allowed when "Is Component?" is Yes.',
        });
      }
      const issues =
        lab.type === "NOL"
          ? checkExclusionCodes(lab.exclusionCodes, record.certificateType)
          : checkCitationCodes(lab.citationCodes, record.certificateType);
      for (const issue of issues.filter((x) => x.severity === "ERROR")) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["labs", i], message: issue.message });
      }
    });
  });

export type CertificateRecord = z.infer<typeof CertificateRecordSchema>;

export type CertificateWarning = { code: string; message: string; path: string };

export function certificateWarnings(record: CertificateRecord): CertificateWarning[] {
  const warnings: CertificateWarning[] = [];
  record.labs.forEach((lab, i) => {
    const issues =
      lab.type === "NOL"
        ? checkExclusionCodes(lab.exclusionCodes, record.certificateType)
        : checkCitationCodes(lab.citationCodes, record.certificateType);
    for (const issue of issues.filter((x) => x.severity === "WARNING")) {
      warnings.push({
        code: "CODE_NOT_MARKED_FOR_TYPE",
        message: issue.message,
        path: `labs.${i}`,
      });
    }
  });
  if (!record.labs.some((l) => l.type !== "NOL")) {
    warnings.push({
      code: "EXCLUSION_ONLY_CERTIFICATE",
      message:
        "Exclusion-only certificate: CPSC Product Registry still requires a Last Test Date, so the upload date will be used (API Spec V4, lastTestDate).",
      path: "lastTestDate",
    });
  }
  return warnings;
}

export type ValidationIssue = { path: string; message: string };

export function validateCertificate(
  input: unknown,
):
  | { ok: true; record: CertificateRecord; warnings: CertificateWarning[] }
  | { ok: false; issues: ValidationIssue[] } {
  const parsed = CertificateRecordSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    };
  }
  return { ok: true, record: parsed.data, warnings: certificateWarnings(parsed.data) };
}

/** 16 CFR § 1110.17: certificates and supporting records are retained for 5 years. */
export function computeFiveYearRetentionUntil(fromIsoDate: string): string {
  return addYearsClamped(IsoDateSchema.parse(fromIsoDate), 5);
}
