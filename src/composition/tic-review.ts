import {
  type CertificateType,
  type ClauseResolution,
  type FieldProvenance,
  type LabIssue,
  type LabSnapshot,
  checkLab,
  describeNonLatin,
  isLatinOnly,
  resolveClauses,
} from "@/domain";
import {
  type DateKind,
  type ExtractionHazard,
  type Quoted,
  type TestRow,
  type TicExtraction,
  headerCitationOf,
  loadPdfLayout,
  parseTicReport,
} from "@/extraction";

export type ReviewHazard = {
  code: string;
  severity: "INFO" | "WARNING" | "BLOCKER";
  message: string;
  page: number | null;
  quote: string | null;
};

export type ReviewField = {
  path: string;
  label: string;
  value: string;
  provenance: FieldProvenance | null;
  issues: string[];
};

export type CitationCandidate = {
  code: string | null;
  resolution: ClauseResolution["status"];
  note: string;
  sourceText: string;
  page: number;
  quote: string;
  proposed: boolean;
};

export type SkuReview = {
  sku: string;
  fields: ReviewField[];
  citations: CitationCandidate[];
  labIssues: LabIssue[];
};

export type TicReview = {
  documentId: string;
  pageCount: number;
  certificateType: CertificateType;
  extraction: TicExtraction;
  skuReviews: SkuReview[];
  hazards: ReviewHazard[];
};

export type ReviewOptions = {
  certificateType: CertificateType;
  labSnapshot: LabSnapshot | null;
  today: string;
};

const LAST_TEST_DATE_KINDS: readonly DateKind[] = [
  "TEST_PERFORMANCE_END",
  "RETEST_CONFIRMATION",
  "INITIAL_SCREENING",
];

function provenanceOf(documentId: string, q: Quoted<string>): FieldProvenance {
  return { kind: "EXTRACTED", documentId, page: q.page, quote: q.quote, origin: "RULE" };
}

function field(
  documentId: string,
  path: string,
  label: string,
  q: Quoted<string> | null,
  fallback = "",
): ReviewField {
  const value = q?.value ?? fallback;
  const issues: string[] = [];
  if (!isLatinOnly(value))
    issues.push(`Contains non-Latin characters rejected by CPSC: ${describeNonLatin(value)}.`);
  if (!q && value === "") issues.push("Not found in the report — importer must enter it.");
  return { path, label, value, provenance: q ? provenanceOf(documentId, q) : null, issues };
}

function lastTestDate(extraction: TicExtraction): Quoted<string> | null {
  const retest = extraction.dates.find((d) => d.kind === "RETEST_CONFIRMATION");
  const candidates = extraction.dates.filter(
    (d) => LAST_TEST_DATE_KINDS.includes(d.kind) && !(retest && d.kind === "INITIAL_SCREENING"),
  );
  const latest = candidates.sort((a, b) => b.date.value.localeCompare(a.date.value))[0];
  return latest?.date ?? null;
}

function rowsForSku(rows: readonly TestRow[], sku: string | null): TestRow[] {
  return rows.filter(
    (r) => r.appliesToSkus === "ALL" || sku === null || r.appliesToSkus.includes(sku),
  );
}

export function citationCandidates(
  rows: readonly TestRow[],
  kind: CertificateType,
): CitationCandidate[] {
  const out: CitationCandidate[] = [];
  for (const row of rows.filter((r) => r.proposesCitation)) {
    for (const res of resolveClauses(row.citationText, kind, row.citationContext)) {
      const code = res.status === "EXACT" || res.status === "PARENT_ROLLUP" ? res.code : null;
      const key = code ?? `${res.status}:${row.citationText}`;
      if (out.some((c) => (c.code ?? `${c.resolution}:${c.sourceText}`) === key)) continue;
      out.push({
        code,
        resolution: res.status,
        note: res.note,
        sourceText: row.citationText,
        page: row.page,
        quote: row.quote,
        proposed:
          code !== null &&
          (res.status === "EXACT" || res.status === "PARENT_ROLLUP") &&
          res.applicable,
      });
    }
  }
  return out;
}

function compositionHazards(
  extraction: TicExtraction,
  pages: Awaited<ReturnType<typeof loadPdfLayout>>,
  kind: CertificateType,
): ReviewHazard[] {
  const hazards: ReviewHazard[] = [];
  for (const ref of extraction.references) {
    if (!isLatinOnly(ref.value.value)) {
      hazards.push({
        code: "NON_LATIN_REFERENCE",
        severity: "WARNING",
        message: `Reference "${ref.value.value}" contains ${describeNonLatin(ref.value.value)}. CPSC rejects non-Latin characters, so it cannot be used as a Product or Version ID as written; copy IDs exactly from the CPSC record instead.`,
        page: ref.value.page,
        quote: ref.value.quote,
      });
    }
  }
  const header = headerCitationOf(pages);
  if (header) {
    for (const res of resolveClauses(header.value, kind, "FREE_TEXT")) {
      if (res.status === "AMBIGUOUS_CHILDREN" || res.status === "NOT_LISTED") {
        hazards.push({
          code: "HEADER_CITATION_NEEDS_REVIEW",
          severity: "INFO",
          message: res.note,
          page: header.page,
          quote: header.quote,
        });
      }
    }
  }
  return hazards;
}

export async function buildTicReview(
  documentId: string,
  bytes: Uint8Array,
  options: ReviewOptions,
): Promise<TicReview> {
  return buildTicReviewFromPages(documentId, await loadPdfLayout(bytes), options);
}

export type LoadedPages = Awaited<ReturnType<typeof loadPdfLayout>>;

export function buildTicReviewFromPages(
  documentId: string,
  pages: LoadedPages,
  options: ReviewOptions,
): TicReview {
  const extraction = parseTicReport(documentId, pages);
  const testDate = lastTestDate(extraction);
  const reportId =
    extraction.reportNumber ??
    extraction.references.find((r) => r.field === "LAB_REPORT_REF")?.value ??
    null;
  const labId = extraction.cpscLabIds[0] ?? null;
  const model = extraction.references.find((r) => r.field === "CLIENT_ITEM_MODEL")?.value ?? null;

  const products =
    extraction.products.length > 0
      ? extraction.products.map((p) => ({ sku: p.sku, gtin: p.gtin, color: p.color }))
      : [{ sku: model, gtin: null, color: null }];

  const skuReviews: SkuReview[] = products.map((p) => {
    const skuValue = p.sku?.value ?? null;
    const citations = citationCandidates(
      rowsForSku(extraction.testRows, skuValue),
      options.certificateType,
    );
    const codes = citations.filter((c) => c.proposed && c.code !== null).map((c) => c.code ?? "");
    const primary = p.gtin ?? p.sku;
    const fields: ReviewField[] = [
      field(documentId, "primaryProductId", "Primary Product ID", primary),
      {
        path: "primaryProductIdType",
        label: "Primary Product ID Type",
        value: p.gtin ? "GTIN" : extraction.products.length > 0 ? "SKU" : "Model Number",
        provenance: primary ? provenanceOf(documentId, primary) : null,
        issues: [],
      },
      field(documentId, "productName", "Product Name (Model)", extraction.productName ?? model),
      field(documentId, "color", "Product/Model Color", p.color),
      field(
        documentId,
        "manufacturer.name",
        "Manufacturer (factory, from report)",
        extraction.manufacturer,
      ),
      field(documentId, "labs.0.cpscLabId", "Lab 1 CPSC-ID", labId),
      field(documentId, "labs.0.testReportId", "Lab 1 Test Report ID", reportId),
      field(documentId, "lastTestDate", "Last Test Date", testDate),
    ];
    if (p.gtin && p.sku)
      fields.splice(2, 0, field(documentId, "additionalIdentifiers.SKU", "SKU", p.sku));
    const labIssues = labId
      ? checkLab(labId.value, options.certificateType, codes, options.labSnapshot, options.today)
      : [];
    return { sku: skuValue ?? "(unidentified product)", fields, citations, labIssues };
  });

  const hazards: ReviewHazard[] = [
    ...extraction.hazards.map((h: ExtractionHazard) => ({ ...h })),
    ...compositionHazards(extraction, pages, options.certificateType),
  ];

  return {
    documentId,
    pageCount: pages.length,
    certificateType: options.certificateType,
    extraction,
    skuReviews,
    hazards,
  };
}
