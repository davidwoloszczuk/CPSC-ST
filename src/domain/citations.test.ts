import { describe, expect, it } from "vitest";
import {
  checkCitationCodes,
  checkExclusionCodes,
  lookupCitation,
  resolveClauses,
} from "./citations";

describe("citation lookup and clause resolution", () => {
  it("resolves exact ASTM clauses from a mechanical table", () => {
    const [r] = resolveClauses("4.7", "CPC", "ASTM_TABLE");
    expect(r).toMatchObject({ status: "EXACT", code: "4.7", applicable: true });
  });

  it("rolls a child clause up to its listed parent and flags it", () => {
    const [r] = resolveClauses("4.6.1", "CPC", "ASTM_TABLE");
    expect(r).toMatchObject({ status: "PARENT_ROLLUP", code: "4.6", fromClause: "4.6.1" });
  });

  it("never invents a code for an unlisted clause", () => {
    const [r] = resolveClauses("4.2", "CPC", "ASTM_TABLE");
    expect(r?.status).toBe("NOT_LISTED");
  });

  it("refuses to map a bare clause number in free text", () => {
    const [r] = resolveClauses("Section 4.7 applies", "CPC", "FREE_TEXT");
    expect(r).toMatchObject({ status: "NOT_LISTED", clause: null });
  });

  it("returns every reference in a combined cell without choosing among narrower 1250.x codes", () => {
    const rs = resolveClauses("16 CFR 1250 / ASTM F963-23 Sec. 4.3.5.2", "CPC", "FREE_TEXT");
    expect(rs.map((r) => r.status)).toEqual(["AMBIGUOUS_CHILDREN", "EXACT"]);
    expect(rs[0]?.status === "AMBIGUOUS_CHILDREN" && rs[0].children).toContain("1250.4");
  });

  it("reports ambiguity instead of choosing among narrower codes", () => {
    const [r] = resolveClauses("ASTM F963 Sec. 4.3.5", "CPC", "FREE_TEXT");
    expect(r?.status).toBe("AMBIGUOUS_CHILDREN");
  });

  it("errors on unknown codes and warns when a code is not marked for the certificate type", () => {
    expect(checkCitationCodes(["9999"], "CPC")[0]?.severity).toBe("ERROR");
    expect(checkCitationCodes(["4.1"], "GCC")[0]?.severity).toBe("WARNING");
    expect(checkCitationCodes(["1303"], "GCC")).toEqual([]);
    expect(checkExclusionCodes(["4.14.6"], "CPC")).toEqual([]);
    expect(lookupCitation("1250")).toBeUndefined();
  });
});
