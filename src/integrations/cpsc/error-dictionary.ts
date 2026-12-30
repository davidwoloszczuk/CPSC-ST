export type ErrorCategory =
  | "CERTIFICATE_DATA"
  | "TRADE_PARTY_DATA"
  | "CITATION_EXCLUSION_TESTING"
  | "UNKNOWN";
export type DictionaryEntry = { readonly message: string; readonly field: string };

/** CPSC eFiling API Specifications V4, Error Code Dictionary (verbatim; Gate 1 verifies against the PDF). */
export const CPSC_ERROR_DICTIONARY: Readonly<Record<string, DictionaryEntry>> = {
  "1001": { message: "The Product Name is invalid.", field: "name" },
  "1002": { message: "The Trade/Brand Name is invalid.", field: "tradeBrandName" },
  "1003": { message: "The Product ID Type is invalid.", field: "primaryProductIdType" },
  "1004": { message: "The Product ID is invalid.", field: "primaryProductId" },
  "1007": { message: "The Product Identifier Type is invalid.", field: "identType" },
  "1008": { message: "The GTIN is invalid.", field: "identifiers[#].identifier" },
  "1009": { message: "The UPC is invalid.", field: "identifiers[#].identifier" },
  "1010": { message: "The SKU is invalid.", field: "identifiers[#].identifier" },
  "1011": { message: "The Model Number is invalid.", field: "identifiers[#].identifier" },
  "1012": { message: "The Serial Number is invalid.", field: "identifiers[#].identifier" },
  "1013": { message: "The Registered Number is invalid.", field: "identifiers[#].identifier" },
  "1014": { message: "The Alternate Identifier is invalid.", field: "identifiers[#].identifier" },
  "1015": { message: "The Color is invalid.", field: "color" },
  "1016": { message: "The Style is invalid.", field: "style" },
  "1017": { message: "The Description is invalid.", field: "description" },
  "1018": { message: "The Manufacture Date is invalid.", field: "manufactureDate" },
  "1019": { message: "The Production Start Date is invalid.", field: "productionStartDate" },
  "1020": { message: "The Production End Date is invalid.", field: "productionEndDate" },
  "1021": { message: "The Lot Number is invalid.", field: "lotNumber" },
  "1022": { message: "The Lot Assigned By is invalid.", field: "lotNumberAssignedBy" },
  "1023": { message: "The Certificate Type is invalid.", field: "certificateType" },
  "1024": { message: "The Last Test Date is invalid.", field: "lastTestDate" },
  "1025": { message: "The Certificate Version is invalid.", field: "versionId" },
  "1028": { message: "The Product was not found.", field: "versionIdToUpdate" },
  "2002": {
    message: "The Name for the <TRADE_PARTY_TYPE> is invalid.",
    field: "<TRADE_PARTY_TYPE>.name",
  },
  "2003": {
    message: "The Alternate ID for the <TRADE_PARTY_TYPE> is invalid.",
    field: "<TRADE_PARTY_TYPE>.alternateId",
  },
  "2004": {
    message: "The GLN for the <TRADE_PARTY_TYPE> is invalid.",
    field: "<TRADE_PARTY_TYPE>.gln",
  },
  "2005": {
    message:
      "The Alternate ID for the <TRADE_PARTY_TYPE> is already being used by an existing <TRADE_PARTY_TYPE>.",
    field: "<TRADE_PARTY_TYPE>.alternateId",
  },
  "2006": {
    message:
      "The GLN for the <TRADE_PARTY_TYPE> is already being used by an existing <TRADE_PARTY_TYPE>.",
    field: "<TRADE_PARTY_TYPE>.gln",
  },
  "2007": {
    message: "The Address Line 1 for the <TRADE_PARTY_TYPE> is invalid.",
    field: "<TRADE_PARTY_TYPE>.addressLine1",
  },
  "2008": {
    message: "The Address Line 2 for the <TRADE_PARTY_TYPE> is invalid.",
    field: "<TRADE_PARTY_TYPE>.addressLine2",
  },
  "2009": {
    message: "The Apartment/Suite Number for the <TRADE_PARTY_TYPE> is invalid.",
    field: "<TRADE_PARTY_TYPE>.aptNumber",
  },
  "2010": {
    message: "The Country for the <TRADE_PARTY_TYPE> is invalid.",
    field: "<TRADE_PARTY_TYPE>.country",
  },
  "2011": {
    message: "The City for the <TRADE_PARTY_TYPE> is invalid.",
    field: "<TRADE_PARTY_TYPE>.city",
  },
  "2012": {
    message: "The State/Province for the <TRADE_PARTY_TYPE> is invalid.",
    field: "<TRADE_PARTY_TYPE>.stateProvince",
  },
  "2013": {
    message: "The Zip/Postal Code for the <TRADE_PARTY_TYPE> is invalid.",
    field: "<TRADE_PARTY_TYPE>.postalCode",
  },
  "2014": {
    message: "The Phone Number for the <TRADE_PARTY_TYPE> is invalid.",
    field: "<TRADE_PARTY_TYPE>.phone",
  },
  "2015": {
    message: "The Email Address for the <TRADE_PARTY_TYPE> is invalid.",
    field: "<TRADE_PARTY_TYPE>.email",
  },
  "2016": {
    message: "The Small Batch Manufacturer ID for the manufacturer is invalid.",
    field: "manufacturer.sbmId",
  },
  "2019": {
    message:
      "The Alternate ID for the <TRADE_PARTY_TYPE> is already being created in a previous bulk row.",
    field: "<TRADE_PARTY_TYPE>.alternateId",
  },
  "2020": {
    message: "The GLN for the <TRADE_PARTY_TYPE> is already being created in a previous bulk row.",
    field: "<TRADE_PARTY_TYPE>.gln",
  },
  "2022": {
    message: "The Point of Contact for Test Results Records type is invalid.",
    field: "poc.type",
  },
  "2023": {
    message: "The Laboratory Type for the <LAB_NUMBER> is invalid.",
    field: "labs[#].type",
  },
  "2024": {
    message: "The Alternate ID for the <TRADE_PARTY_TYPE> was not found.",
    field: "<TRADE_PARTY_TYPE>.alternateId",
  },
  "2025": {
    message: "The GLN for the <TRADE_PARTY_TYPE> was not found.",
    field: "<TRADE_PARTY_TYPE>.gln",
  },
  "2026": { message: "No Labs or Exclusions were specified.", field: "N/A" },
  "2027": { message: "Lab <#> was not found.", field: "labs[#].cpscId" },
  "3002": { message: "Lab <#> has an invalid Test URL.", field: "labs[#].testURL" },
  "3003": { message: "Lab <#> has an invalid Test Report ID.", field: "labs[#].testReportId" },
  "3004": {
    message: "Lab <#> has an invalid Test Report Access Key.",
    field: "labs[#].testReportAccessKey",
  },
  "3005": {
    message: "Lab <#> has an invalid Component Description.",
    field: "labs[#].componentDescription",
  },
  "3006": { message: "Lab <#> could not find citation <#>.", field: "labs[#].citationCodes" },
  "3007": {
    message: "Lab <#> does not have a citation specified.",
    field: "labs[#].citationCodes",
  },
  "3008": { message: "Testing exclusion code not recognized.", field: "exemptions" },
};

export type ImportError = {
  code: string;
  category: ErrorCategory;
  field: string;
  message: string;
  inDictionary: boolean;
  dictionaryMessage: string | null;
  remedy: string;
};

export function categoryOf(code: string): ErrorCategory {
  const n = Number(code);
  if (n >= 1000 && n <= 1999) return "CERTIFICATE_DATA";
  if (n >= 2000 && n <= 2999) return "TRADE_PARTY_DATA";
  if (n >= 3000 && n <= 3999) return "CITATION_EXCLUSION_TESTING";
  return "UNKNOWN";
}

const REMEDIES: Readonly<Record<ErrorCategory, string>> = {
  CERTIFICATE_DATA:
    "Correct the certificate field in the workspace, have the importer re-approve it, and re-export.",
  TRADE_PARTY_DATA:
    "Reconcile the trade party against getTradeParties: reuse the existing GLN/Alternate ID instead of creating a duplicate.",
  CITATION_EXCLUSION_TESTING:
    "Check citation/exclusion codes against the CPSC code lists and the lab's 4-digit CPSC ID.",
  UNKNOWN:
    "Code is not in the API V4 Error Code Dictionary; contact EFilingSupport@cpsc.gov with the import log.",
};

export function parseImportError(raw: {
  errorCode?: unknown;
  errorField?: unknown;
  errorMessage?: unknown;
}): ImportError {
  const code = String(raw.errorCode ?? "");
  const entry = CPSC_ERROR_DICTIONARY[code];
  const category = categoryOf(code);
  return {
    code,
    category,
    field: typeof raw.errorField === "string" ? raw.errorField : (entry?.field ?? ""),
    message: typeof raw.errorMessage === "string" ? raw.errorMessage : (entry?.message ?? ""),
    inDictionary: entry !== undefined,
    dictionaryMessage: entry?.message ?? null,
    remedy: REMEDIES[category],
  };
}
