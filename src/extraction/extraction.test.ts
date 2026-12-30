import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildLayoutPage } from "./layout";
import { type LlmSuggestionPort, collectLlmCandidates } from "./llm-port";
import { loadPdfLayout } from "./pdf-layout";
import { verifyQuote } from "./provenance";
import { parseTicReport } from "./tic-report-parser";

const fixture = (name: string) =>
  loadPdfLayout(
    new Uint8Array(fs.readFileSync(path.join(process.cwd(), "tests", "fixtures", name))),
  );

describe("layout reconstruction", () => {
  it("groups items into lines top-down and cells left-right", () => {
    const page = buildLayoutPage(1, [
      { x: 200, y: 700, text: "Value" },
      { x: 50, y: 701, text: "Field" },
      { x: 50, y: 680, text: "Row  2" },
    ]);
    expect(page.lines.map((l) => l.text)).toEqual(["Field Value", "Row 2"]);
  });
});

describe("provenance guard", () => {
  const pages = [buildLayoutPage(2, [{ x: 50, y: 700, text: "Report No. GZTT-2026-08841" }])];
  it("accepts a verbatim quote containing the value", () => {
    expect(
      verifyQuote(pages, {
        page: 2,
        quote: "Report No. GZTT-2026-08841",
        value: "GZTT-2026-08841",
      }),
    ).toBeNull();
  });
  it("rejects wrong pages, paraphrases, and values outside the quote", () => {
    expect(verifyQuote(pages, { page: 1, quote: "Report No." })?.reason).toBe("PAGE_NOT_FOUND");
    expect(verifyQuote(pages, { page: 2, quote: "Report number GZTT" })?.reason).toBe(
      "QUOTE_NOT_ON_PAGE",
    );
    expect(verifyQuote(pages, { page: 2, quote: "Report No.", value: "GZTT-9" })?.reason).toBe(
      "VALUE_NOT_IN_QUOTE",
    );
  });
});

describe("LLM suggestions are candidates only", () => {
  it("keeps grounded suggestions and drops hallucinated or unrequested ones", async () => {
    const pages = await fixture("fixture-b-asterisk-screening-retest.pdf");
    const port: LlmSuggestionPort = {
      suggest: async () => [
        {
          field: "manufacturer",
          value: "Shantou Hongda Toy Co., Ltd.",
          page: 1,
          quote: "Manufacturer Shantou Hongda Toy Co., Ltd.",
        },
        {
          field: "manufacturer",
          value: "Hongda Global Ltd",
          page: 1,
          quote: "Manufacturer Hongda Global Ltd",
        },
        { field: "htsGuess", value: "x", page: 1, quote: "Report No." },
      ],
    };
    const r = await collectLlmCandidates(port, "b", pages, ["manufacturer"]);
    expect(r.accepted.map((a) => a.candidate.value)).toEqual(["Shantou Hongda Toy Co., Ltd."]);
    expect(r.rejected.map((x) => x.failure.reason)).toEqual([
      "QUOTE_NOT_ON_PAGE",
      "FIELD_NOT_REQUESTED",
    ]);
  });
});

describe("TIC parser on fixtures", () => {
  it("keeps every extracted quote verbatim on its page", async () => {
    for (const f of [
      "fixture-a-multi-sku-eurofins-addendum.pdf",
      "fixture-b-asterisk-screening-retest.pdf",
      "fixture-c-mixed-us-canada-trading-company.pdf",
    ]) {
      const pages = await fixture(f);
      const x = parseTicReport(f, pages);
      const quotes = [
        ...x.dates.map((d) => d.date),
        ...x.products.flatMap((p) => [p.sku, p.color, p.gtin].filter((v) => v !== null)),
        ...x.references.map((r) => r.value),
        ...[x.applicant, x.manufacturer, x.reportNumber, x.productName].filter((v) => v !== null),
        ...x.testRows.map((r) => ({ page: r.page, quote: r.quote })),
      ];
      for (const q of quotes) expect(verifyQuote(pages, q), JSON.stringify(q)).toBeNull();
    }
  });

  it("never turns asterisk screening rows into failures", async () => {
    const x = parseTicReport("b", await fixture("fixture-b-asterisk-screening-retest.pdf"));
    expect(
      x.testRows.filter((r) => r.table === "SCREENING" && r.status === "INCONCLUSIVE"),
    ).toHaveLength(3);
    expect(x.testRows.some((r) => r.status === "F")).toBe(false);
    expect(x.productName?.value).toBe("Painted Die-Cast Toy Vehicles (Model DC-88)");
  });
});
