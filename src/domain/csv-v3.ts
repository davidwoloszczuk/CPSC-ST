import type { LabEntry, PartyDetails, TradePartyRef } from "./certificate";
import { toCsvDate, toCsvMonthYear } from "./dates";
import { CSV_V3_LAB2_BLOCK, CSV_V3_LENGTH_LIMITS, CSV_V3_TEMPLATE_HEADERS } from "./ground-truth";
import type { RegistryStatus } from "./operator-verified-rules";
import type { SignedOffCertificate } from "./sign-off";
import { describeNonLatin, isLatinOnly, sanitizeCsvValue } from "./text-hygiene";
import { type CsvUploadIntent, checkCsvUploadIntent } from "./workspace";

export const CSV_V3_MAX_ROW_CHARACTERS = 5000;
export const CSV_V3_LIST_SEPARATOR = "; ";
export const CSV_V3_LINE_ENDING = "\r\n";

export type CsvIssue = {
  severity: "ERROR" | "WARNING";
  code: string;
  row: number | null;
  header: string | null;
  message: string;
};

export type CsvExportResult =
  | { ok: true; csv: string; headers: string[]; issues: CsvIssue[] }
  | { ok: false; issues: CsvIssue[] };

export type RegistrySnapshot = { status: RegistryStatus; certifiedAt: string | null };

export type CsvExportOptions = {
  uploadDate: string;
  now: string;
  registryStateFor: (draftId: string, currentVersionId: string) => RegistrySnapshot | null;
};

export function buildCsvV3Headers(labCount: number): string[] {
  const headers = [...CSV_V3_TEMPLATE_HEADERS];
  if (labCount <= 2) return headers;
  const lastLab2 = headers.lastIndexOf(CSV_V3_LAB2_BLOCK[CSV_V3_LAB2_BLOCK.length - 1] ?? "");
  const extra: string[] = [];
  for (let n = 3; n <= labCount; n++) {
    extra.push(...CSV_V3_LAB2_BLOCK.map((h) => h.replace(/^Lab 2 /, `Lab ${n} `)));
  }
  headers.splice(lastLab2 + 1, 0, ...extra);
  return headers;
}

function limitFor(header: string): number | undefined {
  return CSV_V3_LENGTH_LIMITS[header.replace(/^Lab \d+ /, "Lab {#} ")];
}

const yn = (b: boolean): string => (b ? "Y" : "N");

function partyColumns(
  prefix: "Manufacturer" | "POC" | `Lab ${number}`,
  d: PartyDetails,
): Record<string, string> {
  return {
    [`${prefix} Name`]: d.name,
    [`${prefix} Address Line 1`]: d.addressLine1,
    [`${prefix} Address Line 2`]: d.addressLine2 ?? "",
    [`${prefix} Apt/Suite Number`]: d.aptSuite ?? "",
    [`${prefix} City`]: d.city,
    [`${prefix} State/Province`]: d.stateProvince ?? "",
    [`${prefix} Country`]: d.country,
    [`${prefix} Zip/Postal Code`]: d.postalCode ?? "",
    [`${prefix} Phone`]: d.phone,
    [`${prefix} Email`]: d.email,
  };
}

function tradePartyColumns(
  prefix: "Manufacturer" | "POC" | `Lab ${number}`,
  party: TradePartyRef,
  issues: CsvIssue[],
  row: number,
): Record<string, string> {
  const columns: Record<string, string> = {
    [`${prefix} Is New?`]: yn(party.isNew),
    [`${prefix} GLN`]: party.gln ?? "",
    [`${prefix} Alternate ID`]: party.alternateId ?? "",
  };
  if (party.details && party.isNew) Object.assign(columns, partyColumns(prefix, party.details));
  if (party.details && !party.isNew) {
    issues.push({
      severity: "WARNING",
      code: "TRADE_PARTY_DETAILS_OMITTED",
      row,
      header: `${prefix} Is New?`,
      message: `${prefix} is an existing trade party (Is New? = N); CPSC ignores name/address on such rows, so they were left out. The GLN/Alternate ID links the existing record.`,
    });
  }
  return columns;
}

function labColumns(
  lab: LabEntry,
  n: number,
  issues: CsvIssue[],
  row: number,
): Record<string, string> {
  const p = `Lab ${n}` as const;
  if (lab.type === "NOL") {
    return {
      [`${p} Type`]: "NOL",
      [`${p} Citation Codes`]: lab.exclusionCodes.join(CSV_V3_LIST_SEPARATOR),
    };
  }
  const columns: Record<string, string> = {
    [`${p} Type`]: lab.type,
    [`${p} Citation Codes`]: lab.citationCodes.join(CSV_V3_LIST_SEPARATOR),
    [`${p} Test Report ID`]: lab.testReportId ?? "",
    [`${p} Test URL`]: lab.testUrl ?? "",
    [`${p} Test Report Access Key`]: lab.testReportAccessKey ?? "",
    [`${p} Is Component?`]: lab.isComponent ? "Yes" : "No",
    [`${p} Component Description`]: lab.componentDescription ?? "",
  };
  if (lab.type === "ITL") {
    columns[`${p} CPSC-ID`] = lab.cpscLabId;
    return columns;
  }
  if (n >= 2) {
    if (!lab.party.alternateId) {
      issues.push({
        severity: "ERROR",
        code: "LAB_BLOCK_NEEDS_ALTERNATE_ID",
        row,
        header: `${p} Alternate ID`,
        message: `The V3 template's ${p} columns have no GLN field; reference this LAB by its Alternate ID or move it to Lab 1.`,
      });
    }
    if (lab.party.isNew) {
      issues.push({
        severity: "ERROR",
        code: "LAB_BLOCK_CANNOT_CREATE_TRADE_PARTY",
        row,
        header: `${p} Is New?`,
        message: `The V3 template's ${p} columns carry no name/address fields; add this lab as a trade party first (or place it in Lab 1), then reference it with Is New? = N.`,
      });
    }
    return {
      ...columns,
      [`${p} Is New?`]: yn(lab.party.isNew),
      [`${p} Alternate ID`]: lab.party.alternateId ?? "",
    };
  }
  return { ...columns, ...tradePartyColumns(p, lab.party, issues, row) };
}

function uploadIntent(cert: SignedOffCertificate): CsvUploadIntent {
  const r = cert.record;
  if (!r.productUpdate || !r.currentVersionId) return { kind: "NEW_CERTIFICATE" };
  return r.currentVersionId === r.newVersionId
    ? { kind: "DATA_UPDATE", currentVersionId: r.currentVersionId, newVersionId: r.newVersionId }
    : { kind: "NEW_VERSION", currentVersionId: r.currentVersionId, newVersionId: r.newVersionId };
}

function rowValues(
  cert: SignedOffCertificate,
  row: number,
  options: CsvExportOptions,
  issues: CsvIssue[],
): Record<string, string> {
  const r = cert.record;
  const values: Record<string, string> = {
    "Product Update": yn(r.productUpdate),
    "Current Version ID": r.currentVersionId ?? "",
    "New Version ID": r.newVersionId,
    "Primary Product ID": r.primaryProductId,
    "Primary Product ID Type": r.primaryProductIdType,
    "Certificate Type": r.certificateType,
    "Product Name (Model)": r.productName,
    "Trade/Brand Name": r.tradeBrandName ?? "",
    "Product/Model Description": r.description ?? "",
    "Product/Model Color": r.color ?? "",
    "Product/Model Style": r.style ?? "",
    "Small Batch Manufacturer CPSC ID": r.manufacturer.smallBatchId ?? "",
    "Manufacture Date": toCsvMonthYear(r.manufactureMonth),
    "Production Start Date": r.productionStartDate ? toCsvDate(r.productionStartDate) : "",
    "Production End Date": r.productionEndDate ? toCsvDate(r.productionEndDate) : "",
    "Lot Number": r.lotNumber ?? "",
    "Lot Number Assigned By": r.lotNumberAssignedBy ?? "",
    "Point of Contact (POC) for Test Result Records": r.poc.type,
  };
  for (const [type, id] of Object.entries(r.additionalIdentifiers)) {
    if (id) values[type] = id;
  }
  Object.assign(values, tradePartyColumns("Manufacturer", r.manufacturer, issues, row));
  if (r.poc.party) Object.assign(values, tradePartyColumns("POC", r.poc.party, issues, row));
  r.labs.forEach((lab, i) => Object.assign(values, labColumns(lab, i + 1, issues, row)));

  if (r.lastTestDate === null) {
    values["Last Test Date"] = toCsvDate(options.uploadDate);
    issues.push({
      severity: "WARNING",
      code: "LAST_TEST_DATE_IS_UPLOAD_DATE",
      row,
      header: "Last Test Date",
      message:
        "Exclusion-only certificate: the CPSC Product Registry still requires a Last Test Date, so the upload date was used (API Spec V4, lastTestDate). Re-check after CPSC updates the application.",
    });
  } else {
    values["Last Test Date"] = toCsvDate(r.lastTestDate);
  }

  const intent = uploadIntent(cert);
  if (intent.kind !== "NEW_CERTIFICATE") {
    const state = options.registryStateFor(cert.draftId, intent.currentVersionId);
    const check = checkCsvUploadIntent(
      intent,
      state?.status ?? null,
      state?.certifiedAt ?? null,
      options.now,
    );
    if (check.severity !== "OK") {
      issues.push({
        severity: check.allowed ? "WARNING" : "ERROR",
        code: check.allowed ? "GRACE_PERIOD_EDIT" : "UPLOAD_INTENT_BLOCKED",
        row,
        header: "New Version ID",
        message: check.message,
      });
    }
  }
  for (const w of cert.warnings) {
    issues.push({ severity: "WARNING", code: w.code, row, header: null, message: w.message });
  }
  return values;
}

export function serializeCsvV3(
  certificates: readonly SignedOffCertificate[],
  options: CsvExportOptions,
): CsvExportResult {
  const issues: CsvIssue[] = [];
  if (certificates.length === 0) {
    return {
      ok: false,
      issues: [
        {
          severity: "ERROR",
          code: "NO_CERTIFICATES",
          row: null,
          header: null,
          message: "Nothing to export.",
        },
      ],
    };
  }
  const labCount = Math.max(...certificates.map((c) => c.record.labs.length));
  const headers = buildCsvV3Headers(labCount);
  const headerSet = new Set(headers);
  const lines = [headers.join(",")];

  certificates.forEach((cert, index) => {
    const row = index + 1;
    const values = rowValues(cert, row, options, issues);
    for (const key of Object.keys(values)) {
      if (!headerSet.has(key)) {
        issues.push({
          severity: "ERROR",
          code: "UNKNOWN_HEADER",
          row,
          header: key,
          message: `Internal mapping produced "${key}", which is not a CSV V3 template header.`,
        });
      }
    }
    const cells = headers.map((header) => {
      const sanitized = sanitizeCsvValue(values[header] ?? "");
      for (const change of sanitized.changes) {
        issues.push({
          severity: "WARNING",
          code: change,
          row,
          header,
          message: `${header}: ${change.replace(/_/g, " ").toLowerCase()} for CSV safety (CSV Guide V3: no commas in field values).`,
        });
      }
      const max = limitFor(header);
      if (max !== undefined && sanitized.value.length > max) {
        issues.push({
          severity: "ERROR",
          code: "LENGTH_LIMIT",
          row,
          header,
          message: `${header} is ${sanitized.value.length} characters; CPSC limit is ${max}. Shorten it at the source — values are never truncated silently.`,
        });
      }
      if (!isLatinOnly(sanitized.value)) {
        issues.push({
          severity: "ERROR",
          code: "NON_LATIN",
          row,
          header,
          message: `${header} contains non-Latin characters rejected by CPSC: ${describeNonLatin(sanitized.value)}.`,
        });
      }
      return sanitized.value;
    });
    const line = cells.join(",");
    if (line.length > CSV_V3_MAX_ROW_CHARACTERS) {
      issues.push({
        severity: "ERROR",
        code: "ROW_TOO_LONG",
        row,
        header: null,
        message: `Row ${row} is ${line.length} characters; CPSC accepts at most ${CSV_V3_MAX_ROW_CHARACTERS} per certificate row.`,
      });
    }
    lines.push(line);
  });

  if (issues.some((i) => i.severity === "ERROR")) return { ok: false, issues };
  return { ok: true, csv: lines.join(CSV_V3_LINE_ENDING) + CSV_V3_LINE_ENDING, headers, issues };
}
