import { type LayoutPage, normalizeSpaces } from "./layout";

export type Quoted<T> = { readonly value: T; readonly page: number; readonly quote: string };

export type ProvenanceFailure = {
  readonly reason: "PAGE_NOT_FOUND" | "QUOTE_NOT_ON_PAGE" | "VALUE_NOT_IN_QUOTE";
  readonly detail: string;
};

function comparable(text: string): string {
  return normalizeSpaces(text.replace(/[\u201C\u201D]/g, '"').replace(/[\u2018\u2019]/g, "'"));
}

export function verifyQuote(
  pages: readonly LayoutPage[],
  candidate: { page: number; quote: string; value?: string },
): ProvenanceFailure | null {
  const page = pages.find((p) => p.page === candidate.page);
  if (!page) return { reason: "PAGE_NOT_FOUND", detail: `Page ${candidate.page} does not exist.` };
  const quote = comparable(candidate.quote);
  if (quote.length === 0 || !comparable(page.text).includes(quote)) {
    return {
      reason: "QUOTE_NOT_ON_PAGE",
      detail: `Quote is not verbatim on page ${candidate.page}.`,
    };
  }
  if (candidate.value !== undefined && !quote.includes(comparable(candidate.value))) {
    return {
      reason: "VALUE_NOT_IN_QUOTE",
      detail: "Proposed value does not appear inside its quote.",
    };
  }
  return null;
}

export function quoted<T>(value: T, page: number, quote: string): Quoted<T> {
  return { value, page, quote: normalizeSpaces(quote) };
}
