import { findNonLatinCharacters } from "./text-hygiene";

export const MAX_PDF_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_PDF_FILE_NAME_LENGTH = 255;

const PDF_MAGIC = [0x25, 0x50, 0x44, 0x46, 0x2d] as const;
const ENCRYPT_MARKER = [0x2f, 0x45, 0x6e, 0x63, 0x72, 0x79, 0x70, 0x74] as const;
const NAME_CHAR_AFTER_MARKER = /[A-Za-z0-9]/;

export type PdfUploadRejection =
  | "EMPTY_FILE"
  | "TOO_LARGE"
  | "NOT_A_PDF"
  | "ENCRYPTED_PDF"
  | "BAD_FILE_NAME";

export type PdfUploadWarning = "NON_LATIN_FILE_NAME" | "NOT_PDF_EXTENSION";

export type PdfUploadCheck =
  | { ok: true; warnings: { code: PdfUploadWarning; message: string }[] }
  | { ok: false; code: PdfUploadRejection; message: string };

export type PdfUploadCandidate = {
  readonly fileName: string;
  readonly size: number;
  readonly bytes: Uint8Array;
};

export function hasPdfMagicBytes(bytes: Uint8Array): boolean {
  return PDF_MAGIC.every((b, i) => bytes[i] === b);
}

function indexOfSequence(bytes: Uint8Array, sequence: readonly number[], from: number): number {
  const first = sequence[0];
  for (let i = bytes.indexOf(first ?? -1, from); i !== -1; i = bytes.indexOf(first ?? -1, i + 1)) {
    if (sequence.every((b, j) => bytes[i + j] === b)) return i;
  }
  return -1;
}

export function declaresEncryption(bytes: Uint8Array): boolean {
  for (
    let at = indexOfSequence(bytes, ENCRYPT_MARKER, 0);
    at !== -1;
    at = indexOfSequence(bytes, ENCRYPT_MARKER, at + 1)
  ) {
    const next = bytes[at + ENCRYPT_MARKER.length];
    if (next === undefined || !NAME_CHAR_AFTER_MARKER.test(String.fromCharCode(next))) return true;
  }
  return false;
}

export function inspectPdfUpload(file: PdfUploadCandidate): PdfUploadCheck {
  const name = file.fileName.trim();
  if (
    name.length === 0 ||
    name.length > MAX_PDF_FILE_NAME_LENGTH ||
    /[\\/]/.test(name) ||
    name.includes("\0")
  )
    return {
      ok: false,
      code: "BAD_FILE_NAME",
      message: `File name must be 1-${MAX_PDF_FILE_NAME_LENGTH} characters with no path separators.`,
    };
  if (file.size === 0 || file.bytes.length === 0)
    return { ok: false, code: "EMPTY_FILE", message: "The file is empty." };
  if (file.size > MAX_PDF_UPLOAD_BYTES || file.bytes.length > MAX_PDF_UPLOAD_BYTES)
    return {
      ok: false,
      code: "TOO_LARGE",
      message: `The file is larger than ${MAX_PDF_UPLOAD_BYTES / (1024 * 1024)} MB. Upload one lab report at a time.`,
    };
  if (!hasPdfMagicBytes(file.bytes))
    return {
      ok: false,
      code: "NOT_A_PDF",
      message:
        'This is not a PDF: the file does not start with "%PDF-". Upload the lab report PDF.',
    };
  if (declaresEncryption(file.bytes))
    return {
      ok: false,
      code: "ENCRYPTED_PDF",
      message:
        "This PDF is encrypted or password-protected, so its text cannot be read. Ask the lab for an unprotected copy.",
    };
  const warnings: { code: PdfUploadWarning; message: string }[] = [];
  if (!/\.pdf$/i.test(name))
    warnings.push({
      code: "NOT_PDF_EXTENSION",
      message: "The file content is a PDF but its name does not end in .pdf.",
    });
  if (findNonLatinCharacters(name).length > 0)
    warnings.push({
      code: "NON_LATIN_FILE_NAME",
      message:
        "The file name has non-Latin characters. That is fine for upload, but CPSC rejects non-Latin characters in any field you file.",
    });
  return { ok: true, warnings };
}

export type LatinTextReport = {
  readonly latinOnly: boolean;
  readonly pagesWithNonLatin: readonly number[];
  readonly sample: string;
};

const LETTER = /^\p{L}$/u;

export function latinTextReport(pages: readonly { page: number; text: string }[]): LatinTextReport {
  const pagesWithNonLatin: number[] = [];
  let sample = "";
  for (const p of pages) {
    const found = findNonLatinCharacters(p.text).filter((c) => LETTER.test(c.char));
    if (found.length === 0) continue;
    pagesWithNonLatin.push(p.page);
    if (sample === "")
      sample = found
        .slice(0, 5)
        .map((c) => c.char)
        .join("");
  }
  return { latinOnly: pagesWithNonLatin.length === 0, pagesWithNonLatin, sample };
}
