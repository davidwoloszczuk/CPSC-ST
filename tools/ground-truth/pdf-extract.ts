import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { EXTRACTED_DIR, GROUND_TRUTH_DIR, PDF_SOURCES, normalizeLineEndings } from "./extract";

fs.mkdirSync(EXTRACTED_DIR, { recursive: true });
for (const pdf of PDF_SOURCES) {
  const out = path.join(EXTRACTED_DIR, `${pdf.replace(/\.pdf$/, "")}.txt`);
  execFileSync("pdftotext", [
    "-table",
    "-enc",
    "UTF-8",
    "-eol",
    "unix",
    path.join(GROUND_TRUTH_DIR, pdf),
    out,
  ]);
  fs.writeFileSync(out, normalizeLineEndings(fs.readFileSync(out, "utf8")));
  console.info(`extracted ${path.relative(GROUND_TRUTH_DIR, out)}`);
}
