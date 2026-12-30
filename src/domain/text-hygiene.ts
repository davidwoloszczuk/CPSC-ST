export type NonLatinCharacter = { char: string; codePoint: string; index: number };

const PRINTABLE_ASCII = /^[\x20-\x7E]$/;
const LATIN_SCRIPT = /^\p{Script=Latin}$/u;
const FULLWIDTH_FORMS = /^[\uFF00-\uFFEF]$/;
const NORMALIZED_WHITESPACE = /^[\t\r\n\u00A0]$/;

function isLatinChar(ch: string): boolean {
  if (PRINTABLE_ASCII.test(ch) || NORMALIZED_WHITESPACE.test(ch)) return true;
  return LATIN_SCRIPT.test(ch) && !FULLWIDTH_FORMS.test(ch);
}

export function findNonLatinCharacters(value: string): NonLatinCharacter[] {
  const found: NonLatinCharacter[] = [];
  let index = 0;
  for (const ch of value) {
    if (!isLatinChar(ch)) {
      found.push({
        char: ch,
        codePoint: `U+${(ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")}`,
        index,
      });
    }
    index += ch.length;
  }
  return found;
}

export function isLatinOnly(value: string): boolean {
  return findNonLatinCharacters(value).length === 0;
}

export function describeNonLatin(value: string): string {
  const chars = findNonLatinCharacters(value);
  return chars.map((c) => `"${c.char}" (${c.codePoint}) at ${c.index}`).join(", ");
}

export type CsvSanitizeChange =
  | "COMMA_REMOVED"
  | "DOUBLE_QUOTE_REMOVED"
  | "LINE_BREAK_REPLACED"
  | "NBSP_REPLACED"
  | "WHITESPACE_COLLAPSED";

export type CsvSanitized = { value: string; changes: CsvSanitizeChange[] };

export function sanitizeCsvValue(raw: string): CsvSanitized {
  const changes: CsvSanitizeChange[] = [];
  let value = raw;
  if (/[\r\n\t]/.test(value)) {
    value = value.replace(/[\r\n\t]+/g, " ");
    changes.push("LINE_BREAK_REPLACED");
  }
  if (value.includes("\u00A0")) {
    value = value.replace(/\u00A0/g, " ");
    changes.push("NBSP_REPLACED");
  }
  if (value.includes(",")) {
    value = value.replace(/,/g, "");
    changes.push("COMMA_REMOVED");
  }
  if (value.includes('"')) {
    value = value.replace(/"/g, "");
    changes.push("DOUBLE_QUOTE_REMOVED");
  }
  const collapsed = value.replace(/ {2,}/g, " ").trim();
  if (collapsed !== value) {
    value = collapsed;
    changes.push("WHITESPACE_COLLAPSED");
  }
  return { value, changes };
}
