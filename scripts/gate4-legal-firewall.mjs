#!/usr/bin/env node
/**
 * Gate 4: Static legal-firewall check enforcing 19 U.S.C. § 1641 and CBP HQ Ruling H350722.
 * Scans src/ and tests/ for prohibited customs-brokerage functionality and unsafe certification defaults.
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SCAN_DIRS = [path.join(ROOT, "src"), path.join(ROOT, "tests")];
const CODE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".json"]);

const FIREWALL_RULES = [
  {
    id: "HTSUS_CLASSIFIER",
    regex: /\b(?:classifyHts|htsusClassifier|assignHtsCode|predictHts|htsClassification)\b/i,
    fix: "Remove 8/10-digit HTSUS classification logic. Importer or licensed customs broker supplies HTS codes; this workspace only references CPSC flagging guidance.",
  },
  {
    id: "HTSUS_10DIGIT_LITERAL",
    regex: /\b\d{4}\.\d{2}\.\d{2}\.\d{2}\b/,
    fix: "Remove hardcoded 10-digit HTSUS tariff numbers. Never classify merchandise in code.",
  },
  {
    id: "CBP_FORM_5106",
    regex: /\b(?:form\s*5106|form5106|cbp5106)\b/i,
    fix: "Remove CBP Form 5106 logic. Importer identity filing with CBP is outside this workspace's scope (19 U.S.C. § 1641).",
  },
  {
    id: "POA_INTERMEDIATION",
    regex: /\b(?:poaIntermediat|customsPoa|grantPoa|power\s+of\s+attorney)\b/i,
    fix: "Remove Power of Attorney (POA) intermediation logic. This workspace must not mediate broker POAs (CBP HQ Ruling H350722).",
  },
  {
    id: "ABI_ACE_DIRECT_SUBMISSION",
    regex:
      /\b(?:abiSubmit|aceSubmit|catairSubmit|submitToAce|transmitToCbp|submitPgaMessageSet)\b/i,
    fix: "Remove direct ACE/ABI/CATAIR submission logic. Export draft data for the importer's own CPSC Product Registry account or licensed broker only.",
  },
  {
    id: "BROKER_FEE_SPLIT",
    regex: /\b(?:brokerFeeSplit|perEntryFee|entryFeeSplit|customsFeeSplit)\b/i,
    fix: "Remove broker per-entry fee split logic to preserve non-brokerage SaaS boundaries (19 U.S.C. § 1641).",
  },
  {
    id: "DO_CERTIFY_TRUE_DEFAULT",
    regex: /\bdoCertify\s*[:=]\s*true\b/,
    fix: "Change doCertify default to false. Under 16 CFR Part 1110, certification requires explicit human importer authorization per certificate.",
  },
];

function walk(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walk(full));
    } else if (CODE_EXTENSIONS.has(path.extname(entry.name))) {
      results.push(full);
    }
  }
  return results;
}

const files = SCAN_DIRS.flatMap(walk);
const violations = [];

for (const file of files) {
  const rel = path.relative(ROOT, file);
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

if (violations.length > 0) {
  console.error("FAIL: Gate 4 legal-firewall violations detected:\n");
  for (const v of violations) {
    console.error(`  - ${v}`);
  }
  process.exit(1);
}

console.info(`PASS: Gate 4 legal-firewall scanned ${files.length} files (0 violations).`);
