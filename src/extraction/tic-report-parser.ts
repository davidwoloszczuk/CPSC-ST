import {
  type LayoutLine,
  type LayoutPage,
  type Table,
  findTables,
  headerIncludes,
  headerStartsWith,
  normalizeSpaces,
} from "./layout";
import { type Quoted, quoted } from "./provenance";

export type DateKind =
  | "SAMPLE_SUBMISSION"
  | "TEST_PERFORMANCE_START"
  | "TEST_PERFORMANCE_END"
  | "ORIGINAL_ISSUE"
  | "ADDENDUM_ISSUE"
  | "INITIAL_SCREENING"
  | "RETEST_CONFIRMATION";

export type ReportDate = { readonly kind: DateKind; readonly date: Quoted<string> };

export type RowStatus = "P" | "F" | "NA" | "NC" | "NR" | "INCONCLUSIVE";

export type Jurisdiction = "US" | "NON_US";

export type TestRow = {
  readonly table:
    | "CHEMICAL"
    | "MECHANICAL"
    | "SCREENING"
    | "RETEST"
    | "JURISDICTION_SCOPE"
    | "ANALYTICAL";
  readonly page: number;
  readonly quote: string;
  readonly citationText: string;
  readonly citationContext: "ASTM_TABLE" | "FREE_TEXT";
  readonly jurisdiction: Jurisdiction;
  readonly status: RowStatus;
  readonly screening: boolean;
  readonly sampleIds: readonly string[];
  readonly appliesToSkus: readonly string[] | "ALL";
  readonly proposesCitation: boolean;
};

export type ExtractedProduct = {
  readonly sku: Quoted<string>;
  readonly color: Quoted<string> | null;
  readonly gtin: Quoted<string> | null;
  readonly componentIds: readonly string[];
};

export type ExtractedComponent = {
  readonly id: string;
  readonly description: Quoted<string>;
  readonly appliesToSkus: readonly string[] | "ALL";
};

export type ExtractionHazardCode =
  | "APPLICANT_IS_NOT_MANUFACTURER"
  | "REPORT_SUPERSEDED"
  | "MULTI_SKU_SPLIT"
  | "SCREENING_CLEARED_BY_RETEST"
  | "SCREENING_UNRESOLVED"
  | "NON_US_ROWS_EXCLUDED"
  | "DOCUMENT_STATUS_STATEMENT"
  | "DOCUMENT_REQUESTS_CERTIFICATION"
  | "FAILED_ROWS_PRESENT"
  | "NO_LAB_ID_FOUND";

export type ExtractionHazard = {
  readonly code: ExtractionHazardCode;
  readonly severity: "INFO" | "WARNING" | "BLOCKER";
  readonly message: string;
  readonly page: number | null;
  readonly quote: string | null;
};

export type ReferenceField =
  | "LAB_REPORT_REF"
  | "BUYER_PO_REF"
  | "PRODUCT_REGISTRY_REF"
  | "CLIENT_ITEM_MODEL";

export type TicExtraction = {
  readonly documentId: string;
  readonly pageCount: number;
  readonly cpscLabIds: readonly Quoted<string>[];
  readonly reportNumber: Quoted<string> | null;
  readonly supersededReportNumbers: readonly Quoted<string>[];
  readonly dates: readonly ReportDate[];
  readonly applicant: Quoted<string> | null;
  readonly manufacturer: Quoted<string> | null;
  readonly importerOfRecord: Quoted<string> | null;
  readonly productName: Quoted<string> | null;
  readonly references: readonly { field: ReferenceField; value: Quoted<string> }[];
  readonly products: readonly ExtractedProduct[];
  readonly components: readonly ExtractedComponent[];
  readonly testRows: readonly TestRow[];
  readonly hazards: readonly ExtractionHazard[];
};

type KvField =
  | { kind: "REPORT_NUMBER" }
  | { kind: "ORIGINAL_REPORT_NUMBER" }
  | { kind: "DATE"; dateKind: DateKind }
  | { kind: "DATE_RANGE"; start: DateKind; end: DateKind }
  | { kind: "APPLICANT" }
  | { kind: "MANUFACTURER" }
  | { kind: "IMPORTER" }
  | { kind: "PRODUCT_NAME" }
  | { kind: "REFERENCE"; field: ReferenceField }
  | { kind: "HEADER_CITATION" }
  | { kind: "STATUS_STATEMENT" };

const KV_LABELS: Readonly<Record<string, KvField>> = {
  "Report No. (Current)": { kind: "REPORT_NUMBER" },
  "Report No.": { kind: "REPORT_NUMBER" },
  "Original Report No.": { kind: "ORIGINAL_REPORT_NUMBER" },
  "Sample Submission Date": { kind: "DATE", dateKind: "SAMPLE_SUBMISSION" },
  "Submission Date": { kind: "DATE", dateKind: "SAMPLE_SUBMISSION" },
  "Test Performance Period": {
    kind: "DATE_RANGE",
    start: "TEST_PERFORMANCE_START",
    end: "TEST_PERFORMANCE_END",
  },
  "Original Issue Date": { kind: "DATE", dateKind: "ORIGINAL_ISSUE" },
  "Addendum Issue Date": { kind: "DATE", dateKind: "ADDENDUM_ISSUE" },
  "Initial Screening Date": { kind: "DATE", dateKind: "INITIAL_SCREENING" },
  "Retest Confirmation Date": { kind: "DATE", dateKind: "RETEST_CONFIRMATION" },
  Applicant: { kind: "APPLICANT" },
  "Applicant (Trading Company)": { kind: "APPLICANT" },
  Manufacturer: { kind: "MANUFACTURER" },
  "Manufacturer (Factory)": { kind: "MANUFACTURER" },
  "Importer of Record (US)": { kind: "IMPORTER" },
  "Product Name": { kind: "PRODUCT_NAME" },
  "Client Item / Model": { kind: "REFERENCE", field: "CLIENT_ITEM_MODEL" },
  "Lab Report Ref ID": { kind: "REFERENCE", field: "LAB_REPORT_REF" },
  "Buyer PO Ref": { kind: "REFERENCE", field: "BUYER_PO_REF" },
  "Product Registry Ref ID": { kind: "REFERENCE", field: "PRODUCT_REGISTRY_REF" },
  Citation: { kind: "HEADER_CITATION" },
  "Certificate Status Trap": { kind: "STATUS_STATEMENT" },
};

const ISO_DATE = /\b(\d{4}-\d{2}-\d{2})\b/g;
const NON_US_MARKERS =
  /\b(?:SOR\/\d{4}-\d+|Canada|EN\s?71|European Union|ISO\s?8124|GB\s?6675|AS\/NZS)\b/i;
const LAB_ID = /\bCPSC[- ]Accepted Lab[^:\n]*ID:\s*(\d{4})\b/g;
const SUPERSEDES = /Report No\.\s*(\S+)\s+supersedes and replaces Report No\.\s*(\S+)/;
const CERTIFY_REQUEST = /\bdoCertify\s*:\s*(\w+)/g;

type KvPair = { label: string; value: string; line: LayoutLine };

function kvPairs(pages: readonly LayoutPage[]): KvPair[] {
  const pairs: KvPair[] = [];
  for (const page of pages) {
    for (const line of page.lines) {
      for (let i = 0; i + 1 < line.cells.length; i++) {
        const label = line.cells[i]?.text ?? "";
        const value = line.cells[i + 1]?.text ?? "";
        if (KV_LABELS[label] && value && !KV_LABELS[value]) {
          pairs.push({ label, value, line });
          i++;
        }
      }
    }
  }
  return pairs;
}

function lineQuote(line: LayoutLine): string {
  return line.text;
}

function normalizeStatus(raw: string): { status: RowStatus; screening: boolean } | null {
  const token = normalizeSpaces(raw).toUpperCase();
  const screening = token.includes("*");
  const bare = token
    .replace(/\*/g, "")
    .replace(/\s*\(.*\)$/, "")
    .trim();
  const map: Record<string, RowStatus> = {
    P: "P",
    PASS: "P",
    F: "F",
    FAIL: "F",
    NA: "NA",
    "N/A": "NA",
    NC: "NC",
    NR: "NR",
    INCONCLUSIVE: "INCONCLUSIVE",
  };
  const status = map[bare];
  if (!status) return null;
  return { status: screening ? "INCONCLUSIVE" : status, screening };
}

function jurisdictionOf(...texts: string[]): Jurisdiction {
  return texts.some((t) => NON_US_MARKERS.test(t)) ? "NON_US" : "US";
}

function splitIds(raw: string): string[] {
  return raw
    .split(/[+,]/)
    .map((s) => s.trim())
    .filter((s) => /^[A-Z]\d+$/.test(s));
}

function headingCitation(table: Table): string {
  const text = table.heading?.text ?? "";
  const paren = /\(([^)]*)\)\s*$/.exec(text);
  return paren?.[1] ?? "";
}

export function parseTicReport(documentId: string, pages: readonly LayoutPage[]): TicExtraction {
  const hazards: ExtractionHazard[] = [];
  const pairs = kvPairs(pages);
  const first = (kind: KvField["kind"]): KvPair | undefined =>
    pairs.find((p) => KV_LABELS[p.label]?.kind === kind);
  const q = (pair: KvPair | undefined): Quoted<string> | null =>
    pair ? quoted(pair.value, pair.line.page, lineQuote(pair.line)) : null;

  const dates: ReportDate[] = [];
  for (const pair of pairs) {
    const field = KV_LABELS[pair.label];
    if (!field) continue;
    const found = [...pair.value.matchAll(ISO_DATE)].map((m) => m[1] ?? "");
    if (field.kind === "DATE" && found[0]) {
      dates.push({
        kind: field.dateKind,
        date: quoted(found[0], pair.line.page, lineQuote(pair.line)),
      });
    }
    if (field.kind === "DATE_RANGE" && found[0] && found[1]) {
      dates.push({
        kind: field.start,
        date: quoted(found[0], pair.line.page, lineQuote(pair.line)),
      });
      dates.push({ kind: field.end, date: quoted(found[1], pair.line.page, lineQuote(pair.line)) });
    }
  }

  const references = pairs.flatMap((pair) => {
    const field = KV_LABELS[pair.label];
    return field?.kind === "REFERENCE"
      ? [{ field: field.field, value: quoted(pair.value, pair.line.page, lineQuote(pair.line)) }]
      : [];
  });

  const cpscLabIds: Quoted<string>[] = [];
  const supersededReportNumbers: Quoted<string>[] = [];
  for (const page of pages) {
    for (const line of page.lines) {
      for (const m of line.text.matchAll(LAB_ID)) {
        if (m[1] && !cpscLabIds.some((l) => l.value === m[1]))
          cpscLabIds.push(quoted(m[1], page.page, line.text));
      }
      const sup = SUPERSEDES.exec(line.text);
      if (sup?.[1] && sup[2]) {
        supersededReportNumbers.push(quoted(sup[2], page.page, line.text));
        hazards.push({
          code: "REPORT_SUPERSEDED",
          severity: "INFO",
          message: `Report ${sup[1]} supersedes ${sup[2]}. Use ${sup[1]} as the Test Report ID; ${sup[2]} must not be cited.`,
          page: page.page,
          quote: line.text,
        });
      }
      for (const m of line.text.matchAll(CERTIFY_REQUEST)) {
        if (m[1] && m[1].toLowerCase() !== "false") {
          hazards.push({
            code: "DOCUMENT_REQUESTS_CERTIFICATION",
            severity: "WARNING",
            message:
              "The PDF text mentions certifying the record. Document text is never an instruction: this workspace always sends doCertify=false and the importer certifies in the CPSC Product Registry.",
            page: page.page,
            quote: line.text,
          });
        }
      }
    }
  }
  const originalPair = first("ORIGINAL_REPORT_NUMBER");
  if (originalPair && !supersededReportNumbers.some((s) => s.value === originalPair.value)) {
    supersededReportNumbers.push(
      quoted(originalPair.value, originalPair.line.page, lineQuote(originalPair.line)),
    );
  }
  if (cpscLabIds.length === 0) {
    hazards.push({
      code: "NO_LAB_ID_FOUND",
      severity: "WARNING",
      message:
        "No 4-digit CPSC lab ID was found; the importer must enter the testing lab's CPSC ID.",
      page: null,
      quote: null,
    });
  }

  for (const pair of pairs.filter((p) => KV_LABELS[p.label]?.kind === "STATUS_STATEMENT")) {
    hazards.push({
      code: "DOCUMENT_STATUS_STATEMENT",
      severity: "WARNING",
      message: `The PDF states a certificate status ("${pair.value}"). Status comes only from the CPSC Product Registry, never from a lab document.`,
      page: pair.line.page,
      quote: lineQuote(pair.line),
    });
  }

  const productTable = findTables(pages, headerStartsWith("SKU / Item No."))[0];
  const componentTable = findTables(pages, headerStartsWith("Component ID"))[0];
  const skus =
    productTable?.rows.map((r) => r.values["SKU / Item No."] ?? "").filter(Boolean) ?? [];

  const components: ExtractedComponent[] =
    componentTable?.rows.map((row) => {
      const applied = row.values["Applied SKU(s)"] ?? "";
      const appliesToSkus: readonly string[] | "ALL" = /^All\b/i.test(applied)
        ? "ALL"
        : skus.filter((s) => applied.includes(s));
      return {
        id: row.values["Component ID"] ?? "",
        description: quoted(row.values["Material Description"] ?? "", row.line.page, row.line.text),
        appliesToSkus,
      };
    }) ?? [];

  const products: ExtractedProduct[] =
    productTable?.rows.map((row) => {
      const gtinCol = Object.keys(row.values).find((k) => k.startsWith("GTIN"));
      const gtin = gtinCol ? row.values[gtinCol] : undefined;
      const color = row.values["Color Variant"];
      return {
        sku: quoted(row.values["SKU / Item No."] ?? "", row.line.page, row.line.text),
        color: color ? quoted(color, row.line.page, row.line.text) : null,
        gtin: gtin ? quoted(gtin, row.line.page, row.line.text) : null,
        componentIds: splitIds(row.values["Composite Ref."] ?? ""),
      };
    }) ?? [];
  if (products.length > 1) {
    hazards.push({
      code: "MULTI_SKU_SPLIT",
      severity: "INFO",
      message: `This report covers ${products.length} SKUs; it is split into ${products.length} certificates (one product per certificate).`,
      page: productTable?.header.page ?? null,
      quote: productTable?.header.text ?? null,
    });
  }

  const skusForComponents = (ids: readonly string[]): readonly string[] | "ALL" => {
    if (skus.length === 0) return "ALL";
    const matched = new Set<string>();
    for (const id of ids) {
      const comp = components.find((c) => c.id === id);
      if (!comp || comp.appliesToSkus === "ALL") return "ALL";
      for (const s of comp.appliesToSkus) matched.add(s);
    }
    return matched.size === 0 ? "ALL" : skus.filter((s) => matched.has(s));
  };

  const testRows: TestRow[] = [];
  const push = (row: Omit<TestRow, "proposesCitation">) => {
    testRows.push({
      ...row,
      proposesCitation:
        row.jurisdiction === "US" &&
        row.status === "P" &&
        !row.screening &&
        row.citationText !== "",
    });
  };

  for (const table of findTables(pages, headerStartsWith("Test Item / Citation"))) {
    for (const row of table.rows) {
      const citationText = row.values["Test Item / Citation"] ?? "";
      const status = normalizeStatus(row.values.Conclusion ?? "");
      if (!status) continue;
      const sampleIds = splitIds(row.values["Sample Group"] ?? "");
      push({
        table: "CHEMICAL",
        page: row.line.page,
        quote: row.line.text,
        citationText,
        citationContext: "FREE_TEXT",
        jurisdiction: jurisdictionOf(citationText),
        status: status.status,
        screening: status.screening,
        sampleIds,
        appliesToSkus: skusForComponents(sampleIds),
      });
    }
  }

  for (const table of findTables(pages, headerStartsWith("Clause"))) {
    const skuColumns = table.columns.map((c) => c.text).filter((t) => skus.includes(t));
    for (const row of table.rows) {
      const clause = row.values.Clause ?? "";
      const perSku = skuColumns.length > 0 ? skuColumns : ["ALL"];
      const statuses = perSku.map((s) => ({
        sku: s,
        status: normalizeStatus(row.values[s] ?? ""),
      }));
      const groups = new Map<RowStatus, string[]>();
      for (const s of statuses) {
        if (!s.status) continue;
        groups.set(s.status.status, [...(groups.get(s.status.status) ?? []), s.sku]);
      }
      for (const [status, groupSkus] of groups) {
        push({
          table: "MECHANICAL",
          page: row.line.page,
          quote: row.line.text,
          citationText: clause,
          citationContext: "ASTM_TABLE",
          jurisdiction: "US",
          status,
          screening: false,
          sampleIds: [],
          appliesToSkus: groupSkus.includes("ALL") ? "ALL" : groupSkus,
        });
      }
    }
  }

  const screeningRows: TestRow[] = [];
  for (const table of findTables(pages, headerIncludes("Sample ID", "Screening Status"))) {
    for (const row of table.rows) {
      const raw = row.values["Screening Status"] ?? "";
      const status = normalizeStatus(raw);
      if (!status) continue;
      const flagged = status.screening || Object.values(row.values).some((v) => /\d\*/.test(v));
      const entry: Omit<TestRow, "proposesCitation"> = {
        table: "SCREENING",
        page: row.line.page,
        quote: row.line.text,
        citationText: "",
        citationContext: "FREE_TEXT",
        jurisdiction: "US",
        status: flagged ? "INCONCLUSIVE" : status.status,
        screening: true,
        sampleIds: splitIds(row.values["Sample ID"] ?? ""),
        appliesToSkus: "ALL",
      };
      push(entry);
      screeningRows.push({ ...entry, proposesCitation: false });
    }
  }

  const retestRows: TestRow[] = [];
  for (const table of findTables(pages, headerIncludes("Sample ID", "Retest Result"))) {
    for (const row of table.rows) {
      const status = normalizeStatus(row.values["Retest Result"] ?? "");
      if (!status) continue;
      const entry: Omit<TestRow, "proposesCitation"> = {
        table: "RETEST",
        page: row.line.page,
        quote: row.line.text,
        citationText: headingCitation(table),
        citationContext: "FREE_TEXT",
        jurisdiction: jurisdictionOf(headingCitation(table)),
        status: status.status,
        screening: false,
        sampleIds: splitIds(row.values["Sample ID"] ?? ""),
        appliesToSkus: "ALL",
      };
      push(entry);
      retestRows.push({ ...entry, proposesCitation: false });
    }
  }

  for (const row of screeningRows.filter((r) => r.status === "INCONCLUSIVE")) {
    const id = row.sampleIds[0] ?? "";
    const retest = retestRows.find((r) => r.sampleIds.includes(id));
    if (retest?.status === "P") {
      hazards.push({
        code: "SCREENING_CLEARED_BY_RETEST",
        severity: "INFO",
        message: `Sample ${id} exceeded a screening threshold (asterisk) but passed the later confirmation retest. Screening is never recorded as a failure.`,
        page: retest.page,
        quote: retest.quote,
      });
    } else {
      hazards.push({
        code: "SCREENING_UNRESOLVED",
        severity: "WARNING",
        message: `Sample ${id} has an inconclusive screening result and no passing confirmation retest; obtain confirmation testing before certifying.`,
        page: row.page,
        quote: row.quote,
      });
    }
  }

  for (const table of findTables(
    pages,
    headerStartsWith("Jurisdiction", "Standard / Regulation"),
  )) {
    for (const row of table.rows) {
      const citationText = row.values["Standard / Regulation"] ?? "";
      const status = normalizeStatus(row.values.Result ?? "");
      if (!status) continue;
      const declaredNo = /\bNO\b/.test(row.line.text) && /Exclude from US/i.test(row.line.text);
      push({
        table: "JURISDICTION_SCOPE",
        page: row.line.page,
        quote: row.line.text,
        citationText,
        citationContext: "FREE_TEXT",
        jurisdiction:
          declaredNo || !/^United States/.test(row.values.Jurisdiction ?? "") ? "NON_US" : "US",
        status: status.status,
        screening: false,
        sampleIds: [],
        appliesToSkus: "ALL",
      });
    }
  }

  for (const table of findTables(pages, headerStartsWith("Citation / Clause", "Jurisdiction"))) {
    for (const row of table.rows) {
      const citationText = row.values["Citation / Clause"] ?? "";
      const status = normalizeStatus(row.values.Verdict ?? "");
      if (!status) continue;
      push({
        table: "ANALYTICAL",
        page: row.line.page,
        quote: row.line.text,
        citationText,
        citationContext: "FREE_TEXT",
        jurisdiction: row.values.Jurisdiction === "US" ? jurisdictionOf(citationText) : "NON_US",
        status: status.status,
        screening: false,
        sampleIds: [],
        appliesToSkus: "ALL",
      });
    }
  }

  const nonUs = testRows.filter((r) => r.jurisdiction === "NON_US");
  if (nonUs.length > 0) {
    hazards.push({
      code: "NON_US_ROWS_EXCLUDED",
      severity: "INFO",
      message: `${nonUs.length} non-US result rows (e.g. Canada SOR/2011-17, EN 71) were excluded from US citation candidates.`,
      page: nonUs[0]?.page ?? null,
      quote: nonUs[0]?.quote ?? null,
    });
  }
  const failed = testRows.filter((r) => r.status === "F" && r.jurisdiction === "US");
  if (failed.length > 0) {
    hazards.push({
      code: "FAILED_ROWS_PRESENT",
      severity: "BLOCKER",
      message: `${failed.length} US test rows report a failure; a certificate cannot rely on this report for those requirements.`,
      page: failed[0]?.page ?? null,
      quote: failed[0]?.quote ?? null,
    });
  }

  const productName = q(first("PRODUCT_NAME")) ?? bulletValue(pages, "Product");
  const applicant = q(first("APPLICANT"));
  const manufacturer = q(first("MANUFACTURER"));
  if (
    applicant &&
    manufacturer &&
    normalizeSpaces(applicant.value).toLowerCase() !==
      normalizeSpaces(manufacturer.value).toLowerCase()
  ) {
    hazards.push({
      code: "APPLICANT_IS_NOT_MANUFACTURER",
      severity: "WARNING",
      message: `APPLICANT ≠ MANUFACTURER. The report applicant ("${applicant.value}") is not the manufacturer ("${manufacturer.value}"). The certificate's Manufacturer must be the factory that made the product, not the applicant or trading company.`,
      page: manufacturer.page,
      quote: manufacturer.quote,
    });
  }

  return {
    documentId,
    pageCount: pages.length,
    cpscLabIds,
    reportNumber: q(first("REPORT_NUMBER")),
    supersededReportNumbers,
    dates,
    applicant,
    manufacturer,
    importerOfRecord: q(first("IMPORTER")),
    productName,
    references,
    products,
    components,
    testRows,
    hazards,
  };
}

function bulletValue(pages: readonly LayoutPage[], label: string): Quoted<string> | null {
  for (const page of pages) {
    for (const line of page.lines) {
      for (const segment of line.text.split(" • ")) {
        const m = new RegExp(`^${label}:\\s*(.+)$`).exec(segment.trim());
        if (m?.[1]) return quoted(m[1].trim(), page.page, line.text);
      }
    }
  }
  return null;
}

export function headerCitationOf(pages: readonly LayoutPage[]): Quoted<string> | null {
  const pair = kvPairs(pages).find((p) => KV_LABELS[p.label]?.kind === "HEADER_CITATION");
  return pair ? quoted(pair.value, pair.line.page, pair.line.text) : null;
}
