import { describe, expect, it } from "vitest";
import { findNonLatinCharacters, isLatinOnly, sanitizeCsvValue } from "./text-hygiene";

describe("text hygiene", () => {
  it("accepts ASCII and Latin-script letters", () => {
    expect(isLatinOnly("Café Ångström Łódź #12-B/3")).toBe(true);
  });

  it("rejects CJK, full-width forms and dashes outside ASCII with code points", () => {
    expect(findNonLatinCharacters("宁波")).toHaveLength(2);
    expect(isLatinOnly("ＡＢＣ")).toBe(false);
    expect(findNonLatinCharacters("REG-101.A — 2026")[0]).toMatchObject({
      codePoint: "U+2014",
      index: 10,
    });
  });

  it("removes commas and quotes, flattens line breaks, and reports each change", () => {
    const r = sanitizeCsvValue(' Ningbo, "WoodCraft"\r\nToys  ');
    expect(r.value).toBe("Ningbo WoodCraft Toys");
    expect(r.changes).toEqual([
      "LINE_BREAK_REPLACED",
      "COMMA_REMOVED",
      "DOUBLE_QUOTE_REMOVED",
      "WHITESPACE_COLLAPSED",
    ]);
  });
});
