import fs from "node:fs";
import path from "node:path";
import { EXTRACTED_DIR } from "./extract";

export function normalizeForQuote(text: string): string {
  return text
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractedText(file: string): string {
  return normalizeForQuote(fs.readFileSync(path.join(EXTRACTED_DIR, file), "utf8"));
}

export const MAX_FRAGMENT_GAP = 40;

export type Quote = string | readonly string[];

export function fragmentsInOrder(text: string, fragments: readonly string[]): boolean {
  if (fragments.length === 0) return false;
  let cursor = -1;
  for (const raw of fragments) {
    const fragment = normalizeForQuote(raw);
    if (fragment === "") return false;
    const found = cursor < 0 ? text.indexOf(fragment) : text.indexOf(fragment, cursor);
    if (found < 0) return false;
    if (cursor >= 0 && found - cursor > MAX_FRAGMENT_GAP) return false;
    cursor = found + fragment.length;
  }
  return true;
}

export function quoteText(quote: Quote): string {
  return typeof quote === "string" ? quote : quote.join(" ");
}

export function isVerbatim(file: string, quote: Quote): boolean {
  const text = extractedText(file);
  return typeof quote === "string"
    ? text.includes(normalizeForQuote(quote))
    : fragmentsInOrder(text, quote);
}
