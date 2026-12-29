import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CPSC_CSV_V3_REQUIRED_HEADERS, buildRegistryDraftPayload } from "./registry-adapter";

describe("CPSC registry adapter", () => {
  it("always sets doCertify to false on built draft payloads", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 19 }).filter((s) => s.trim().length > 0),
        fc.string({ minLength: 1, maxLength: 80 }).filter((s) => s.trim().length > 0),
        fc.string({ minLength: 1, maxLength: 50 }).filter((s) => s.trim().length > 0),
        (id, name, mfg) => {
          const payload = buildRegistryDraftPayload({
            primaryProductId: id,
            certificateType: "CPC",
            productName: name,
            manufacturerId: mfg,
            citationCodes: ["16 CFR 1250"],
          });
          return payload.doCertify === false;
        },
      ),
    );
  });

  it("includes required CSV Upload V3 header names", () => {
    expect(CPSC_CSV_V3_REQUIRED_HEADERS).toContain("Primary Product ID");
    expect(CPSC_CSV_V3_REQUIRED_HEADERS).toContain("Certificate Type");
  });
});
