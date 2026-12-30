import {
  CITATION_CODES,
  type CitationCodeEntry,
  NO_CERTIFICATE_REQUIRED,
  TESTING_EXCLUSIONS,
  type TestingExclusionEntry,
} from "./ground-truth";

export type CertificateKind = "CPC" | "GCC";

const CITATIONS = new Map(CITATION_CODES.map((c) => [c.code, c]));
const EXCLUSIONS = new Map(TESTING_EXCLUSIONS.map((e) => [e.code, e]));

export function lookupCitation(code: string): CitationCodeEntry | undefined {
  return CITATIONS.get(code);
}

export function lookupExclusion(code: string): TestingExclusionEntry | undefined {
  return EXCLUSIONS.get(code);
}

export function isNoCertificateRequiredCode(code: string): boolean {
  return NO_CERTIFICATE_REQUIRED.some((n) => n.code === code);
}

export function appliesTo(entry: { cpc: boolean; gcc: boolean }, kind: CertificateKind): boolean {
  return kind === "CPC" ? entry.cpc : entry.gcc;
}

export type ClauseResolution =
  | { status: "EXACT"; code: string; entry: CitationCodeEntry; applicable: boolean; note: string }
  | {
      status: "PARENT_ROLLUP";
      code: string;
      fromClause: string;
      entry: CitationCodeEntry;
      applicable: boolean;
      note: string;
    }
  | { status: "AMBIGUOUS_CHILDREN"; clause: string; children: string[]; note: string }
  | { status: "NOT_LISTED"; clause: string | null; note: string };

type ParsedClause = { family: "ASTM" | "CFR" | "USC"; clause: string };

const CLAUSE_PATTERNS: readonly { family: ParsedClause["family"]; regex: RegExp }[] = [
  {
    family: "CFR",
    regex: /\b16\s*C\.?F\.?R\.?\s*(?:§\s*|Part\s+)?(\d{4}(?:\.\d+)?[a-z]?(?:\([a-z0-9]+\))*)/gi,
  },
  { family: "USC", regex: /\b15\s*U\.?\s*S\.?\s*C\.?\s*(?:§\s*)?(\d{4}[a-z]?)/gi },
  {
    family: "ASTM",
    regex: /\bASTM\s*F963(?:-\d{2})?\s*(?:Sec\.?|Section|§)?\s*(\d+(?:\.\d+)+(?:\(\d+\))?)/gi,
  },
];
const BARE_ASTM_CLAUSE = /^\s*(\d+(?:\.\d+)*(?:\(\d+\))?)\s*$/;

export function parseClauses(text: string, context: "ASTM_TABLE" | "FREE_TEXT"): ParsedClause[] {
  const found: { index: number; clause: ParsedClause }[] = [];
  for (const { family, regex } of CLAUSE_PATTERNS) {
    for (const m of text.matchAll(regex)) {
      if (m[1]) found.push({ index: m.index ?? 0, clause: { family, clause: m[1] } });
    }
  }
  if (found.length === 0 && context === "ASTM_TABLE") {
    const bare = BARE_ASTM_CLAUSE.exec(text);
    if (bare?.[1]) return [{ family: "ASTM", clause: bare[1] }];
  }
  return found.sort((a, b) => a.index - b.index).map((f) => f.clause);
}

function childrenOf(clause: string): string[] {
  return CITATION_CODES.map((c) => c.code).filter(
    (code) => code.startsWith(`${clause}.`) || code.startsWith(`${clause}(`),
  );
}

function parentOf(clause: string): string | null {
  const withoutParen = clause.replace(/\([^)]*\)$/, "");
  if (withoutParen !== clause) return withoutParen;
  const lastDot = clause.lastIndexOf(".");
  return lastDot > 0 ? clause.slice(0, lastDot) : null;
}

export function resolveClauses(
  text: string,
  kind: CertificateKind,
  context: "ASTM_TABLE" | "FREE_TEXT",
): ClauseResolution[] {
  const parsed = parseClauses(text, context);
  if (parsed.length === 0) {
    return [
      {
        status: "NOT_LISTED",
        clause: null,
        note: "No explicit 16 CFR, 15 U.S.C., or ASTM F963 clause reference; importer must select the code manually.",
      },
    ];
  }
  return parsed.map((p) => resolveParsedClause(p, kind));
}

function resolveParsedClause(parsed: ParsedClause, kind: CertificateKind): ClauseResolution {
  const exact = CITATIONS.get(parsed.clause);
  if (exact) {
    return {
      status: "EXACT",
      code: exact.code,
      entry: exact,
      applicable: appliesTo(exact, kind),
      note: `Exact match in CPSC citation list (row ${exact.sourceRow}).`,
    };
  }
  const children = childrenOf(parsed.clause);
  if (children.length > 0) {
    return {
      status: "AMBIGUOUS_CHILDREN",
      clause: parsed.clause,
      children,
      note: `"${parsed.clause}" is not a listed code; the CPSC list only has narrower codes (${children.join(", ")}). Importer must choose.`,
    };
  }
  if (parsed.family === "ASTM") {
    let parent = parentOf(parsed.clause);
    while (parent) {
      const entry = CITATIONS.get(parent);
      if (entry) {
        return {
          status: "PARENT_ROLLUP",
          code: entry.code,
          fromClause: parsed.clause,
          entry,
          applicable: appliesTo(entry, kind),
          note: `Report clause ${parsed.clause} rolls up to listed ASTM section ${entry.code}; importer must confirm.`,
        };
      }
      parent = parentOf(parent);
    }
  }
  return {
    status: "NOT_LISTED",
    clause: parsed.clause,
    note: `"${parsed.clause}" is not an eFiling citation code in the CPSC list.`,
  };
}

export type CodeIssue = {
  code: string;
  severity: "ERROR" | "WARNING";
  message: string;
};

export function checkCitationCodes(codes: readonly string[], kind: CertificateKind): CodeIssue[] {
  const issues: CodeIssue[] = [];
  for (const code of codes) {
    const entry = CITATIONS.get(code);
    if (!entry) {
      issues.push({
        code,
        severity: "ERROR",
        message: `"${code}" is not in the CPSC eFiling citation code list.`,
      });
      continue;
    }
    if (!appliesTo(entry, kind)) {
      issues.push({
        code,
        severity: "WARNING",
        message: `CPSC list does not mark "${code}" (${entry.regulation}) for ${kind} certificates.`,
      });
    }
  }
  return issues;
}

export function checkExclusionCodes(codes: readonly string[], kind: CertificateKind): CodeIssue[] {
  const issues: CodeIssue[] = [];
  for (const code of codes) {
    const entry = EXCLUSIONS.get(code);
    if (!entry) {
      issues.push({
        code,
        severity: "ERROR",
        message: `"${code}" is not in the CPSC testing exclusion code list.`,
      });
      continue;
    }
    if (!appliesTo(entry, kind)) {
      issues.push({
        code,
        severity: "WARNING",
        message: `CPSC list does not mark exclusion "${code}" for ${kind} certificates.`,
      });
    }
  }
  return issues;
}
