import type { LayoutPage } from "./layout";
import { type ProvenanceFailure, type Quoted, verifyQuote } from "./provenance";

export type LlmFieldRequest = {
  readonly documentId: string;
  readonly fields: readonly string[];
  readonly pages: readonly { page: number; text: string }[];
};

export type LlmSuggestion = {
  readonly field: string;
  readonly value: string;
  readonly page: number;
  readonly quote: string;
};

export interface LlmSuggestionPort {
  suggest(request: LlmFieldRequest): Promise<readonly LlmSuggestion[]>;
}

export type AcceptedSuggestion = {
  readonly field: string;
  readonly candidate: Quoted<string>;
  readonly origin: "LLM";
};
export type RejectedSuggestion = {
  readonly suggestion: LlmSuggestion;
  readonly failure: ProvenanceFailure | { reason: "FIELD_NOT_REQUESTED"; detail: string };
};

export async function collectLlmCandidates(
  port: LlmSuggestionPort,
  documentId: string,
  pages: readonly LayoutPage[],
  fields: readonly string[],
): Promise<{ accepted: AcceptedSuggestion[]; rejected: RejectedSuggestion[] }> {
  const suggestions = await port.suggest({
    documentId,
    fields,
    pages: pages.map((p) => ({ page: p.page, text: p.text })),
  });
  const accepted: AcceptedSuggestion[] = [];
  const rejected: RejectedSuggestion[] = [];
  for (const s of suggestions) {
    if (!fields.includes(s.field)) {
      rejected.push({
        suggestion: s,
        failure: { reason: "FIELD_NOT_REQUESTED", detail: `Field "${s.field}" was not requested.` },
      });
      continue;
    }
    const failure = verifyQuote(pages, s);
    if (failure) rejected.push({ suggestion: s, failure });
    else
      accepted.push({
        field: s.field,
        candidate: { value: s.value, page: s.page, quote: s.quote },
        origin: "LLM",
      });
  }
  return { accepted, rejected };
}
