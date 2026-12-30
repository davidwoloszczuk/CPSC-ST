import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { serializeCsvV3 } from "./csv-v3";
import { CSV_V3_LENGTH_LIMITS } from "./ground-truth";
import { type CertificateUnderReview, signOff, startReview } from "./sign-off";
import { APPROVED_AT, IMPORTER, approveAll, baseRecord } from "./test-support/certificate-fixture";
import { isLatinOnly } from "./text-hygiene";

const options = {
  uploadDate: "2026-12-30",
  now: "2026-12-30T12:00:00.000Z",
  registryStateFor: () => null,
};

const hostileChar = fc.constantFrom(
  ",",
  '"',
  "\r",
  "\n",
  "\t",
  "\u00A0",
  " ",
  ";",
  "'",
  "\\",
  "\u2014",
  "宁",
  "Ａ",
  "é",
  "\u0000",
  "=",
  "+",
  "@",
  "-",
);
const latinHostileChar = fc.oneof(
  fc.constantFrom(
    ",",
    '"',
    "\r",
    "\n",
    "\t",
    "\u00A0",
    " ",
    ";",
    "'",
    "\\",
    "=",
    "+",
    "@",
    "-",
    "é",
    "Ø",
  ),
  fc.char(),
);
const hostileString = fc.oneof(
  { arbitrary: fc.array(latinHostileChar, { maxLength: 45 }).map((a) => a.join("")), weight: 6 },
  fc.string({ maxLength: 60 }),
  fc.fullUnicodeString({ maxLength: 40 }),
  fc.array(fc.oneof(hostileChar, fc.char()), { maxLength: 80 }).map((a) => a.join("")),
  fc.integer({ min: 0, max: 420 }).map((n) => "a,".repeat(n)),
);

function limitFor(header: string): number | undefined {
  return CSV_V3_LENGTH_LIMITS[header.replace(/^Lab \d+ /, "Lab {#} ")];
}

describe("Gate 2 — CSV V3 never breaks under adversarial input", () => {
  it("every exported CSV has one field per header, no quotes/line breaks/commas in fields, and respects limits", () => {
    let exported = 0;
    let runs = 0;
    fc.assert(
      fc.property(
        hostileString,
        hostileString,
        hostileString,
        hostileString,
        hostileString,
        (name, brand, desc, color, report) => {
          runs++;
          const record = baseRecord({
            productName: name || "x",
            tradeBrandName: brand,
            description: desc,
            color,
            labs: [
              {
                type: "ITL",
                cpscLabId: "1099",
                citationCodes: ["4.1"],
                testReportId: report,
                isComponent: false,
              },
            ],
          });
          const draft: CertificateUnderReview = approveAll(startReview("p", record, {}));
          const signedOff = signOff(draft, { userId: IMPORTER, signedAt: APPROVED_AT });
          if (!signedOff.ok) {
            expect(signedOff.invalid.length + signedOff.unapproved.length).toBeGreaterThan(0);
            return;
          }
          const result = serializeCsvV3([signedOff.certificate], options);
          if (!result.ok) {
            expect(result.issues.some((i) => i.severity === "ERROR")).toBe(true);
            return;
          }
          exported++;
          expect(result.csv.endsWith("\r\n")).toBe(true);
          const lines = result.csv.slice(0, -2).split("\r\n");
          expect(lines).toHaveLength(2);
          for (const line of lines) {
            expect(line).not.toMatch(/["\r\n]/);
            const fields = line.split(",");
            expect(fields).toHaveLength(result.headers.length);
            expect(line.length).toBeLessThanOrEqual(5000);
          }
          const fields = (lines[1] ?? "").split(",");
          result.headers.forEach((h, i) => {
            const v = fields[i] ?? "";
            expect(isLatinOnly(v)).toBe(true);
            expect(v).toBe(v.trim());
            const max = limitFor(h);
            if (max !== undefined) expect(v.length).toBeLessThanOrEqual(max);
          });
        },
      ),
      { numRuns: 1500, seed: 20261230 },
    );
    expect(runs).toBeGreaterThanOrEqual(1000);
    expect(exported).toBeGreaterThan(100);
  });
});
