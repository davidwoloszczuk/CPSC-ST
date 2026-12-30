import { z } from "zod";
import {
  API_LAB_TYPES,
  API_LOT_ASSIGNED_BY,
  API_POC_TYPES,
  API_PRIMARY_PRODUCT_ID_TYPES,
} from "./endpoints";

export const MAX_CERTIFICATE_ENTRY_CHARACTERS = 5000;

const PRINTABLE_ASCII = /^[\x20-\x7E]$/;
const LATIN = /^\p{Script=Latin}$/u;
const FULLWIDTH = /^[\uFF00-\uFFEF]$/;

export function nonLatinCharacters(value: string): string[] {
  return [...value].filter(
    (ch) => !(PRINTABLE_ASCII.test(ch) || (LATIN.test(ch) && !FULLWIDTH.test(ch))),
  );
}

function text(max: number) {
  return z
    .string()
    .max(max)
    .refine((v) => nonLatinCharacters(v).length === 0, {
      message:
        "Only English/Latin characters are accepted by the CPSC eFiling API (CPSC support ticket #26404).",
    });
}

const mmccyy = z.string().regex(/^(0[1-9]|1[0-2])\/\d{4}$/, "MM/CCYY");
const mmddccyy = z.string().regex(/^(0[1-9]|1[0-2])\/(0[1-9]|[12]\d|3[01])\/\d{4}$/, "MM/DD/CCYY");

const partyFields = {
  gln: text(50),
  alternateId: text(50),
  name: text(100),
  addressLine1: text(100),
  addressLine2: text(100),
  aptNumber: text(10),
  city: text(50),
  stateProvince: text(100),
  country: text(50),
  postalCode: text(10),
  phone: text(20),
  email: text(50),
};

export const ApiLabSchema = z
  .object({
    type: z.enum(API_LAB_TYPES),
    cpscId: z.string().regex(/^(\d{4})?$/),
    ...partyFields,
    citationCodes: z.array(text(50)).min(1),
    testReportId: text(400),
    testURL: text(400),
    testReportAccessKey: text(400),
    isComponent: z.enum(["true", "false"]),
    componentDescription: text(250),
  })
  .strict()
  .superRefine((lab, ctx) => {
    if (lab.type === "ITL" && (lab.gln || lab.alternateId || lab.name || lab.addressLine1)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          "An ITL is referenced only by its 4-digit CPSC Lab ID; never send it as a trade party (CPSC support ticket #26404).",
      });
    }
    if (lab.type === "ITL" && lab.cpscId === "") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "An ITL requires its 4-digit CPSC Lab ID.",
      });
    }
  });

export const CoreProductSchema = z
  .object({
    versionId: text(19).refine((v) => v.length > 0),
    primaryProductId: text(19).refine((v) => v.length > 0),
    primaryProductIdType: z.enum(API_PRIMARY_PRODUCT_ID_TYPES),
    identifiers: z.array(
      z.object({ identifier: text(50), identType: z.enum(API_PRIMARY_PRODUCT_ID_TYPES) }).strict(),
    ),
    certificateType: z.enum(["GCC", "CPC"]),
    name: text(250).refine((v) => v.length > 0),
    tradeBrandName: text(50),
    description: text(250),
    color: text(50),
    style: text(50),
    manufacturer: z.object({ ...partyFields, sbmId: text(50) }).strict(),
    manufactureDate: mmccyy,
    productionStartDate: z.union([mmddccyy, z.literal("")]),
    productionEndDate: z.union([mmddccyy, z.literal("")]),
    lotNumber: text(20),
    lotNumberAssignedBy: z.union([z.enum(API_LOT_ASSIGNED_BY), z.literal("")]),
    lastTestDate: mmddccyy,
    labs: z.array(ApiLabSchema),
    exemptions: z.array(text(50)),
    poc: z.object({ type: z.enum(API_POC_TYPES), ...partyFields }).strict(),
  })
  .strict()
  .superRefine((p, ctx) => {
    if (p.labs.length === 0 && p.exemptions.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "No Labs or Exclusions were specified.",
      });
    }
    const seen = new Set<string>();
    for (const lab of p.labs) {
      if (lab.type !== "ITL" || lab.isComponent === "true") continue;
      if (seen.has(lab.cpscId)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `ITL ${lab.cpscId} listed twice; list each lab once per certificate unless it is a component test (CPSC support ticket #26404).`,
        });
      }
      seen.add(lab.cpscId);
    }
  });

const directiveParty = z
  .object({ isNew: z.enum(["Y", "N"]), gln: z.string(), alternateId: z.string() })
  .strict();

export const DirectivesSchema = z
  .object({
    productUpdate: z.enum(["Y", "N"]),
    versionIdToUpdate: z.string(),
    manufacturer: directiveParty,
    labs: z.array(directiveParty),
    poc: directiveParty,
  })
  .strict();

export const ProductEntrySchema = z
  .object({ coreProduct: CoreProductSchema, directives: DirectivesSchema })
  .strict();

export type CoreProduct = z.infer<typeof CoreProductSchema>;
export type Directives = z.infer<typeof DirectivesSchema>;
export type ProductEntry = z.infer<typeof ProductEntrySchema>;

const statusEnvelope = { statusCode: z.string().optional(), statusMessage: z.string().optional() };

export const ImportResponseSchema = z
  .object({
    ...statusEnvelope,
    importId: z.string().optional(),
    importStatus: z.string().optional(),
  })
  .passthrough();
export const ImportStatusResponseSchema = z
  .object({ ...statusEnvelope, percentComplete: z.string().optional(), importStatus: z.string() })
  .passthrough();
export const ValidationsSchema = z
  .object({
    importedInd: z.string().optional(),
    errorDetectedInd: z.string().optional(),
    errors: z
      .array(
        z
          .object({ errorCode: z.unknown(), errorField: z.unknown(), errorMessage: z.unknown() })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough();
export const ImportLogResponseSchema = z
  .object({
    ...statusEnvelope,
    productList: z.array(
      z
        .object({
          coreProduct: z.unknown(),
          directives: z.unknown(),
          validations: ValidationsSchema.optional(),
        })
        .passthrough(),
    ),
  })
  .passthrough();
export const ExportResponseSchema = z
  .object({
    ...statusEnvelope,
    productList: z.array(
      z.object({ coreProduct: z.unknown(), productMetadata: z.unknown() }).passthrough(),
    ),
  })
  .passthrough();
export const ExportAsyncResponseSchema = z
  .object({
    ...statusEnvelope,
    exportStatus: z.string().optional(),
    exportId: z.string().optional(),
  })
  .passthrough();
export const ExportAsyncStatusResponseSchema = z
  .object({
    ...statusEnvelope,
    percentageComplete: z.string().optional(),
    exportStatus: z.string(),
  })
  .passthrough();
export const CollectionsResponseSchema = z
  .object({
    ...statusEnvelope,
    businessAccountList: z.array(
      z
        .object({
          certifierId: z.string(),
          companyName: z.string().optional(),
          collectionList: z.array(
            z
              .object({
                collectionId: z.string(),
                collectionName: z.string().optional(),
                userRole: z.array(z.string()).optional(),
              })
              .passthrough(),
          ),
        })
        .passthrough(),
    ),
  })
  .passthrough();
export const TradePartySchema = z
  .object({
    tradePartyType: z.string(),
    tradePartyName: z.string().nullable().optional(),
    gln: z.string().nullable().optional(),
    alternateId: z.string().nullable().optional(),
  })
  .passthrough();
export const TradePartiesResponseSchema = z
  .object({ ...statusEnvelope, tradePartyList: z.array(TradePartySchema) })
  .passthrough();
export const TokenExpirationResponseSchema = z
  .object({ ...statusEnvelope, tokenExpiration: z.string() })
  .passthrough();

export type TradeParty = z.infer<typeof TradePartySchema>;
