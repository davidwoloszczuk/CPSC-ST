import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runBoundaryChecks } from "../../scripts/check-boundaries-and-rules.mjs";
import { runGate4 } from "../../scripts/gate4-legal-firewall.mjs";

const roots: string[] = [];

function project(files: Record<string, string>): string {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "gate-selftest-"));
  roots.push(root);
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, content);
  }
  return root;
}

afterEach(() => {
  for (const r of roots.splice(0)) fs.rmSync(r, { recursive: true, force: true });
});

const DC = ["do", "Certify"].join("");

const guarded = {
  "src/domain/csv-v3.ts":
    "export function serializeCsvV3(\n  certificates: readonly SignedOffCertificate[],",
  "src/domain/broker-handoff.ts":
    "certificate: SignedOffCertificate;\nexport function buildBrokerHandoff(input: HandoffInput)",
  "src/composition/draft.ts":
    "export function exportCsvV3(\n  certificates: readonly SignedOffCertificate[],",
};

describe("Gate 4 scanner self-test", () => {
  it.each([
    ["DO_CERTIFY_NOT_FALSE", `const x = { ${DC}: ${"tr"}ue };`],
    ["DO_CERTIFY_NOT_FALSE", `type P = { ${DC}: boolean };`],
    ["DO_CERTIFY_NOT_FALSE", `const q = { ${DC}: "false" };`],
    ["DO_CERTIFY_QUERY_NOT_FALSE", `const q = '?${DC}=${"tr"}ue';`],
    ["HTSUS_10DIGIT_LITERAL", "const t = '9503.00." + "00.71';"],
    ["HTSUS_8DIGIT_LITERAL", "const t = '9503.00." + "00';"],
    ["HTSUS_FIELD", "type E = { htsC" + "ode: string };"],
    ["HTSUS_FIELD", "create table t (hts_c" + "ode text);"],
    [`CBP_FORM_${"51"}06`, `submitForm${"51"}06()`],
    ["POA_INTERMEDIATION", "function upload" + "Poa() {}"],
    ["ABI_ACE_DIRECT_SUBMISSION", "buildPga" + "MessageSet()"],
    ["CBP_HOST", "fetch('https://ace.cbp." + "gov/x')"],
    ["BROKER_FEE_SPLIT", "const perEntry" + "Fee = 5;"],
  ])("flags %s", (id, code) => {
    const { violations } = runGate4(project({ ...guarded, "src/x.ts": code }));
    expect(violations.join("\n")).toContain(`[${id}]`);
  });

  it("accepts doCertify false and z.literal(false)", () => {
    const { violations } = runGate4(
      project({
        ...guarded,
        "src/x.ts":
          "const a = { doCertify: false }; const s = z.object({ doCertify: z.literal(false) }); const q = 'doCertify=false';",
      }),
    );
    expect(violations).toEqual([]);
  });

  it("fails when the composition CSV export stops requiring SignedOffCertificate", () => {
    const { violations } = runGate4(
      project({
        ...guarded,
        "src/composition/draft.ts":
          "export function exportCsvV3(records: readonly CertificateRecord[])",
      }),
    );
    expect(violations.join()).toContain("[SIGN_OFF_REQUIRED] src/composition/draft.ts");
  });

  it("fails when an export path stops requiring SignedOffCertificate", () => {
    const { violations } = runGate4(
      project({
        ...guarded,
        "src/domain/csv-v3.ts":
          "export function serializeCsvV3(certificates: readonly CertificateRecord[])",
      }),
    );
    expect(violations.join()).toContain("[SIGN_OFF_REQUIRED] src/domain/csv-v3.ts");
  });
});

describe("boundary scanner self-test", () => {
  it.each([
    [
      "BOUNDARY",
      { "src/domain/a.ts": "import { x } from '../extraction';", "src/extraction/index.ts": "" },
    ],
    [
      "PUBLIC-API",
      {
        "src/composition/a.ts": "import { x } from '../domain/csv-v3';",
        "src/domain/csv-v3.ts": "",
      },
    ],
    ["DOMAIN-PURITY", { "src/domain/a.ts": "import fs from 'node:fs';" }],
    ["DOMAIN-DETERMINISM", { "src/domain/a.ts": "export const t = Date.now();" }],
    ["EXTRACTION-NO-NETWORK", { "src/extraction/a.ts": "fetch('x');" }],
    ["CPSC-HOST-ONLY", { "src/integrations/cpsc/a.ts": "const u = 'https://example.com/api';" }],
    ["NO-USEEFFECT", { "src/app/a.tsx": "useEffect(() => {});" }],
    ["NO-FOCUSED-TEST", { "src/domain/a.test.ts": "it.only('x', () => {});" }],
    ["NO-EXCUSE-COMMENT", { "src/domain/a.ts": "// TO" + "DO fix later per CPSC" }],
    ["COMMENT-AUTHORITY", { "src/domain/a.ts": "// loops over items" }],
  ])("flags %s", (id, files) => {
    expect(runBoundaryChecks(project(files)).violations.join("\n")).toContain(`[${id}]`);
  });

  it("allows comments that cite CFR or CPSC and URLs inside strings", () => {
    const files = {
      "src/domain/a.ts":
        "/** 16 CFR § 1110.17 retention. */\nexport const u = 'https://efiling.saferproducts.gov/x';",
    };
    expect(runBoundaryChecks(project(files)).violations).toEqual([]);
  });
});
