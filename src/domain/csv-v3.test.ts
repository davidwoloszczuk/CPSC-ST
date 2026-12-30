import { describe, expect, it } from "vitest";
import { CSV_V3_MAX_ROW_CHARACTERS, buildCsvV3Headers, serializeCsvV3 } from "./csv-v3";
import { CSV_V3_TEMPLATE_HEADERS } from "./ground-truth";
import { baseRecord, signed } from "./test-support/certificate-fixture";

const options = {
  uploadDate: "2026-12-30",
  now: "2026-12-30T12:00:00.000Z",
  registryStateFor: () => null,
};

function rowOf(csv: string, header: string, headers: string[], row = 1): string | undefined {
  return csv.split("\r\n")[row]?.split(",")[headers.indexOf(header)];
}

describe("CSV V3 serializer", () => {
  it("emits the 83 template headers unmodified for up to two labs", () => {
    expect(buildCsvV3Headers(2)).toEqual([...CSV_V3_TEMPLATE_HEADERS]);
    expect(buildCsvV3Headers(1)).toHaveLength(83);
  });

  it("adds Lab 3+ blocks by incrementing the Lab 2 pattern before Last Test Date", () => {
    const h = buildCsvV3Headers(3);
    expect(h).toHaveLength(93);
    expect(h.slice(h.indexOf("Lab 3 Type"), h.indexOf("Last Test Date"))).toEqual(
      CSV_V3_TEMPLATE_HEADERS.slice(
        CSV_V3_TEMPLATE_HEADERS.indexOf("Lab 2 Type"),
        CSV_V3_TEMPLATE_HEADERS.indexOf("Last Test Date"),
      ).map((x) => x.replace("Lab 2", "Lab 3")),
    );
  });

  it("formats Manufacture Date MM/CCYY and other dates MM/DD/CCYY", () => {
    const r = serializeCsvV3([signed()], options);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(rowOf(r.csv, "Manufacture Date", r.headers)).toBe("08/2026");
    expect(rowOf(r.csv, "Production Start Date", r.headers)).toBe("08/01/2026");
    expect(rowOf(r.csv, "Last Test Date", r.headers)).toBe("09/11/2026");
    expect(rowOf(r.csv, "Lab 1 Citation Codes", r.headers)).toBe("4.1; 1303");
    expect(r.csv.endsWith("\r\n")).toBe(true);
  });

  it("writes exclusions as Lab Type NOL with semicolon-separated codes and the upload-date quirk", () => {
    const r = serializeCsvV3(
      [
        signed(
          baseRecord({
            labs: [{ type: "NOL", exclusionCodes: ["4.14.6", "4.37.2"] }],
            lastTestDate: null,
          }),
        ),
      ],
      options,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(rowOf(r.csv, "Lab 1 Type", r.headers)).toBe("NOL");
    expect(rowOf(r.csv, "Lab 1 Citation Codes", r.headers)).toBe("4.14.6; 4.37.2");
    expect(rowOf(r.csv, "Last Test Date", r.headers)).toBe("12/30/2026");
    expect(r.issues.map((i) => i.code)).toContain("LAST_TEST_DATE_IS_UPLOAD_DATE");
  });

  it("strips commas from every field and reports it", () => {
    const r = serializeCsvV3([signed(baseRecord({ productName: "Blocks, Red, 24pc" }))], options);
    expect(r.ok && rowOf(r.csv, "Product Name (Model)", r.headers)).toBe("Blocks Red 24pc");
    expect(r.ok && r.issues.some((i) => i.code === "COMMA_REMOVED")).toBe(true);
  });

  it("blocks a new Version ID during the 48-hour grace period", () => {
    const cert = signed(
      baseRecord({ productUpdate: true, currentVersionId: "OLD-V1", newVersionId: "NEW-V2" }),
    );
    const r = serializeCsvV3([cert], {
      ...options,
      registryStateFor: () => ({ status: "Complete", certifiedAt: "2026-12-30T00:00:00.000Z" }),
    });
    expect(r.ok).toBe(false);
    expect(r.issues.find((i) => i.code === "UPLOAD_INTENT_BLOCKED")?.message).toContain("48-hour");
  });

  it("rejects rows over the 5,000-character limit", () => {
    const long = "x".repeat(400);
    const labs = Array.from({ length: 6 }, (_, i) => ({
      type: "ITL" as const,
      cpscLabId: String(1000 + i),
      citationCodes: ["4.1"],
      testReportId: long,
      testUrl: long,
      testReportAccessKey: long,
      isComponent: false,
    }));
    const r = serializeCsvV3([signed(baseRecord({ labs }))], options);
    expect(r.ok).toBe(false);
    expect(r.issues.find((i) => i.code === "ROW_TOO_LONG")?.message).toContain(
      String(CSV_V3_MAX_ROW_CHARACTERS),
    );
  });

  it("puts an ITL only in the CPSC-ID column, never party columns", () => {
    const r = serializeCsvV3([signed()], options);
    expect(r.ok && rowOf(r.csv, "Lab 1 CPSC-ID", r.headers)).toBe("1099");
    expect(r.ok && rowOf(r.csv, "Lab 1 Name", r.headers)).toBe("");
    expect(r.ok && rowOf(r.csv, "Lab 1 Is New?", r.headers)).toBe("");
  });
});
