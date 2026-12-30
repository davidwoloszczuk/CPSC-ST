import citationData from "./generated/citation-codes.json";
import templateData from "./generated/csv-v3-template.json";

export type CitationCodeEntry = {
  readonly code: string;
  readonly regulation: string;
  readonly cpc: boolean;
  readonly gcc: boolean;
  readonly notes: string;
  readonly sourceRow: number;
};

export type TestingExclusionEntry = {
  readonly applicableCitation: string;
  readonly code: string;
  readonly regulation: string;
  readonly productCategory: string;
  readonly cpc: boolean;
  readonly gcc: boolean;
  readonly notes: string;
  readonly sourceRow: number;
};

export type NoCertificateEntry = {
  readonly code: string;
  readonly description: string;
  readonly notes: string;
  readonly sourceRow: number;
};

export const CITATION_SOURCE = { file: citationData.source, sha256: citationData.sha256 } as const;
export const CSV_TEMPLATE_SOURCE = {
  file: templateData.source,
  sha256: templateData.sha256,
} as const;

export const CITATION_CODES: readonly CitationCodeEntry[] = citationData.citationCodes;
export const TESTING_EXCLUSIONS: readonly TestingExclusionEntry[] = citationData.testingExclusions;
export const NO_CERTIFICATE_REQUIRED: readonly NoCertificateEntry[] =
  citationData.noCertificateRequired;

export const CSV_V3_TEMPLATE_HEADERS: readonly string[] = templateData.headers;
export const CSV_V3_LAB1_BLOCK: readonly string[] = templateData.lab1Block;
export const CSV_V3_LAB2_BLOCK: readonly string[] = templateData.lab2Block;

export {
  API_EXPORT_ASYNC_MAX,
  API_EXPORT_SYNC_MAX,
  CSV_V3_LENGTH_LIMITS,
  CSV_V3_LENGTH_LIMIT_PROVENANCE,
  CSV_V3_PRIMARY_PRODUCT_ID_TYPES,
  CSV_V3_POC_TYPES,
  CSV_V3_LAB_TYPES,
  CSV_V3_LOT_ASSIGNED_BY,
  CSV_V3_IS_COMPONENT_VALUES,
  CSV_V3_REQUIRED_HEADERS,
  PDF_FACTS,
  type PdfFact,
  type PdfTextFile,
} from "./pdf-facts";
