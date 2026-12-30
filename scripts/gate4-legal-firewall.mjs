/**
 * Gate 4: Static legal-firewall check enforcing 19 U.S.C. § 1641 and CBP HQ Ruling H350722.
 * Scans src/, tests/, tools/ and supabase/ for prohibited customs-brokerage functionality,
 * unsafe certification defaults, and export/push paths that skip importer sign-off.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SCAN_DIRS = ["src", "tests", "tools", "supabase"];
const CODE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json", ".sql"]);
const SKIP_DIRS = new Set(["node_modules", ".next", "generated"]);

export const FIREWALL_RULES = [
  {
    id: "HTSUS_CLASSIFIER",
    regex:
      /\b(?:classifyHts|htsusClassifier|assignHtsCode|predictHts|htsClassification|suggestHts)\w*/i,
    fix: "Remove HTSUS classification logic. The importer or its licensed customs broker supplies tariff numbers; this workspace never classifies merchandise.",
  },
  {
    id: "HTSUS_FIELD",
    regex: /\b(?:hts_?code|hts_?number|htsus_?code|htsus_?number|tariff_?number|hts_?8|hts_?10)\b/i,
    fix: "Remove HTSUS fields from entry-linked data. Tariff classification tied to an entry is customs business (19 U.S.C. § 1641).",
  },
  {
    id: "HTSUS_10DIGIT_LITERAL",
    regex: /\b\d{4}\.\d{2}\.\d{2}\.\d{2}\b/,
    fix: "Remove hardcoded 10-digit HTSUS tariff numbers. Never classify merchandise in code.",
  },
  {
    id: "HTSUS_8DIGIT_LITERAL",
    regex: /\b\d{4}\.\d{2}\.\d{2}\b/,
    fix: "Remove hardcoded 8-digit HTSUS subheadings. Never classify merchandise in code.",
  },
  {
    id: "CBP_FORM_5106",
    regex: /(?:form[\s_-]*5106|cbp[\s_-]*5106)(?!\d)/i,
    fix: "Remove CBP Form 5106 logic. Importer identity filing with CBP is outside this workspace's scope (19 U.S.C. § 1641).",
  },
  {
    id: "POA_INTERMEDIATION",
    regex:
      /\b(?:poaIntermediat\w*|customsPoa|grantPoa|uploadPoa|storePoa|power\s+of\s+attorney)\b/i,
    fix: "Remove Power of Attorney (POA) hosting or intermediation. This workspace must not mediate broker POAs (CBP HQ Ruling H350722).",
  },
  {
    id: "ABI_ACE_DIRECT_SUBMISSION",
    regex:
      /\b(?:abiSubmit|aceSubmit|catairSubmit|submitToAce|transmitToCbp|submitPgaMessageSet|buildPgaMessage\w*|pgaMessageSet|prefillEntry\w*|aceEntry\w*)\b/i,
    fix: "Remove ACE/ABI/PGA message-set submission or pre-fill logic. Export a read-only reference sheet for the importer's licensed broker only.",
  },
  {
    id: "CBP_HOST",
    regex: /\b(?:ace\.cbp\.gov|cbp\.dhs\.gov|abi\.cbp|ace\.cbp\.dhs\.gov)\b/i,
    fix: "Remove CBP/ACE network endpoints. The only external system is the CPSC eFiling API (src/integrations/cpsc).",
  },
  {
    id: "BROKER_FEE_SPLIT",
    regex:
      /\b(?:brokerFeeSplit|perEntryFee|perShipmentFee|entryFeeSplit|customsFeeSplit|brokerCommission|brokerRevenueShare)\b/i,
    fix: "Remove broker per-entry/per-shipment fee splits or commissions to preserve non-brokerage SaaS boundaries (19 U.S.C. § 1641).",
  },
  {
    id: "DO_CERTIFY_NOT_FALSE",
    regex: /\bdoCertify\b["']?\s*[:=]\s*(?!false\b|z\.literal\(false\))["'\w(]/,
    fix: "doCertify may only ever be the literal false. Under 16 CFR Part 1110 certification requires the importer's explicit action in the CPSC Product Registry.",
  },
  {
    id: "DO_CERTIFY_QUERY_NOT_FALSE",
    regex: /\bdoCertify=(?!false\b)\w/,
    fix: "Send doCertify=false on every /import call; this workspace never auto-certifies.",
  },
];

/** Export and push entry points that must demand a SignedOffCertificate (importer approved every field). */
export const SIGN_OFF_GUARDS = [
  {
    file: "src/domain/csv-v3.ts",
    pattern: /export function serializeCsvV3\(\s*certificates: readonly SignedOffCertificate\[\]/,
  },
  { file: "src/domain/broker-handoff.ts", pattern: /certificate: SignedOffCertificate;/ },
  {
    file: "src/domain/broker-handoff.ts",
    pattern: /export function buildBrokerHandoff\(input: HandoffInput\)/,
  },
  {
    file: "src/composition/draft.ts",
    pattern: /export function exportCsvV3\(\s*certificates: readonly SignedOffCertificate\[\]/,
  },
];

function walk(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) results.push(...walk(full));
    } else if (CODE_EXTENSIONS.has(path.extname(entry.name))) {
      results.push(full);
    }
  }
  return results;
}

export function runGate4(root, extraGuards = []) {
  const files = SCAN_DIRS.flatMap((d) => walk(path.join(root, d)));
  const violations = [];
  for (const file of files) {
    const rel = path.relative(root, file).split(path.sep).join("/");
    if (rel === "scripts/gate4-legal-firewall.mjs") continue;
    const content = fs.readFileSync(file, "utf8");
    for (const rule of FIREWALL_RULES) {
      for (const match of content.matchAll(new RegExp(rule.regex.source, `${rule.regex.flags}g`))) {
        const line = content.slice(0, match.index ?? 0).split("\n").length;
        violations.push(
          `[${rule.id}] ${rel}:${line} matched "${match[0]}". Root-cause fix: ${rule.fix}`,
        );
      }
    }
  }
  for (const guard of [...SIGN_OFF_GUARDS, ...extraGuards]) {
    const full = path.join(root, guard.file);
    const content = fs.existsSync(full) ? fs.readFileSync(full, "utf8") : "";
    if (!guard.pattern.test(content)) {
      violations.push(
        `[SIGN_OFF_REQUIRED] ${guard.file} must match ${guard.pattern}. Root-cause fix: every export/push takes a SignedOffCertificate so no data leaves without the importer approving every field.`,
      );
    }
  }
  return { files: files.length, violations };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { files, violations } = runGate4(process.cwd());
  if (violations.length > 0) {
    console.error("FAIL: Gate 4 legal-firewall violations detected:\n");
    for (const v of violations) console.error(`  - ${v}`);
    process.exit(1);
  }
  console.info(
    `PASS: Gate 4 legal-firewall scanned ${files} files, ${FIREWALL_RULES.length} rules, ${SIGN_OFF_GUARDS.length} sign-off guards (0 violations).`,
  );
}
