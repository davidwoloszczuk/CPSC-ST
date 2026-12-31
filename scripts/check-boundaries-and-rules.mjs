/**
 * Architecture guardrails (Lauren Tan inverse trust pyramid, layer 2: deterministic static rules).
 * Every error message names the root-cause fix so an agent repairs the design instead of the rule.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ISOLATED = new Set([
  "domain",
  "extraction",
  "integrations/cpsc",
  "integrations/supabase",
  "integrations/anthropic",
  "app",
]);
const INNER_LAYERS = new Set([
  "domain",
  "extraction",
  "integrations/cpsc",
  "integrations/supabase",
  "integrations/anthropic",
]);
const CPSC_HOST = "https://efiling.saferproducts.gov";
const ANTHROPIC_HOST = "https://api.anthropic.com";
const VENDOR_SDKS = [
  { prefix: "@supabase/", layer: "integrations/supabase" },
  { prefix: "@anthropic-ai/", layer: "integrations/anthropic" },
];
const MIDDLEWARE_ALLOWED_IMPORTS = new Set(["next/server", "@/integrations/supabase"]);

const CODE_EXTENSIONS = new Set([".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs"]);

const EXCUSE_PATTERNS = [
  { label: "TODO", regex: /\bTODO\b/i },
  { label: "FIXME", regex: /\bFIXME\b/i },
  { label: "HACK", regex: /\bHACK\b/i },
  { label: "workaround", regex: /\bworkaround\b/i },
  { label: "assume", regex: /\bassume[sd]?\b/i },
  { label: "eslint-disable", regex: /eslint-disable/i },
  { label: "biome-ignore", regex: /biome-ignore/i },
  { label: "@ts-ignore", regex: /@ts-ignore/i },
  { label: "@ts-expect-error", regex: /@ts-expect-error/i },
];
const CFR_AUTHORITY_REGEX = /(?:\b\d+\s*CFR\b|\bCFR\b|\bU\.S\.C\.|\bH350722\b|\bASTM\b|\bCPSC\b)/i;

const DOMAIN_FORBIDDEN_IMPORTS =
  /^(?:react|react-dom|next|node:|fs$|path$|http|https|unpdf|pdf-lib)/;
const DOMAIN_FORBIDDEN_CALLS = [
  { label: "fetch(", regex: /\bfetch\s*\(/ },
  { label: "XMLHttpRequest", regex: /\bXMLHttpRequest\b/ },
  { label: "process.env", regex: /\bprocess\.env\b/ },
  { label: "Date.now()", regex: /\bDate\.now\s*\(/ },
  { label: "new Date()", regex: /\bnew Date\s*\(\s*\)/ },
  { label: "Math.random()", regex: /\bMath\.random\s*\(/ },
];

function walk(dir) {
  const results = [];
  if (!fs.existsSync(dir)) return results;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) results.push(...walk(full));
    else if (CODE_EXTENSIONS.has(path.extname(entry.name))) results.push(full);
  }
  return results;
}

function getLayer(LAYERS, filePath) {
  const normalized = path.normalize(filePath);
  for (const layer of LAYERS) {
    if (normalized === layer.dir || normalized.startsWith(layer.dir + path.sep)) return layer;
  }
  return null;
}

function resolveImportTarget(SRC, fromFile, specifier) {
  if (specifier.startsWith("@/")) return path.join(SRC, specifier.slice(2));
  if (specifier.startsWith("./") || specifier.startsWith("../")) {
    return path.resolve(path.dirname(fromFile), specifier);
  }
  return null;
}

function stripStrings(content) {
  return content.replace(/(["'`])(?:\\.|(?!\1)[^\\\n])*\1/g, (m) => " ".repeat(m.length));
}

function extractComments(content) {
  const comments = [];
  const code = stripStrings(content);
  for (const match of code.matchAll(/\/\/[^\n]*/g)) {
    const start = match.index ?? 0;
    comments.push({
      line: lineOf(content, start),
      text: content.slice(start, start + match[0].length),
    });
  }
  for (const match of code.matchAll(/\/\*[\s\S]*?\*\//g)) {
    const start = match.index ?? 0;
    comments.push({
      line: lineOf(content, start),
      text: content.slice(start, start + match[0].length),
    });
  }
  return comments;
}

function lineOf(content, index) {
  return content.slice(0, index).split("\n").length;
}

const isTest = (file) => /\.(test|spec)\.tsx?$/.test(file);

export function runBoundaryChecks(ROOT) {
  const SRC = path.join(ROOT, "src");
  const LAYERS = [
    { name: "domain", dir: path.join(SRC, "domain") },
    { name: "extraction", dir: path.join(SRC, "extraction") },
    { name: "integrations/cpsc", dir: path.join(SRC, "integrations", "cpsc") },
    { name: "integrations/supabase", dir: path.join(SRC, "integrations", "supabase") },
    { name: "integrations/anthropic", dir: path.join(SRC, "integrations", "anthropic") },
    { name: "app", dir: path.join(SRC, "app") },
    { name: "composition", dir: path.join(SRC, "composition") },
  ];
  const violations = [];
  const files = walk(SRC);

  for (const file of files) {
    const relFile = path.relative(ROOT, file);
    const content = fs.readFileSync(file, "utf8");
    const code = stripStrings(content);
    const layer = getLayer(LAYERS, file);
    const layerName = layer?.name ?? null;

    const importRegex = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g;
    for (const match of content.matchAll(importRegex)) {
      const specifier = match[1] ?? "";
      const line = lineOf(content, match.index ?? 0);
      const targetPath = resolveImportTarget(SRC, file, specifier);

      for (const sdk of VENDOR_SDKS) {
        if (specifier.startsWith(sdk.prefix) && layerName !== sdk.layer) {
          violations.push(
            `[VENDOR-SDK-ISOLATION] ${relFile}:${line} imports "${specifier}". Root-cause fix: ${sdk.prefix}* may only be imported inside src/${sdk.layer}; expose a plain function or DTO from src/${sdk.layer}/index.ts and wire it through src/composition.`,
          );
        }
      }
      if (relFile.split(path.sep).join("/") === "src/middleware.ts") {
        if (!MIDDLEWARE_ALLOWED_IMPORTS.has(specifier)) {
          violations.push(
            `[EDGE-MIDDLEWARE] ${relFile}:${line} imports "${specifier}". Root-cause fix: middleware runs on the edge runtime and only refreshes the Supabase session; import only "next/server" and "@/integrations/supabase", and enforce vault access in Server Components via src/composition.`,
          );
        }
      }

      if (layerName === "domain" && !isTest(file) && DOMAIN_FORBIDDEN_IMPORTS.test(specifier)) {
        violations.push(
          `[DOMAIN-PURITY] ${relFile}:${line} imports "${specifier}". Root-cause fix: src/domain is pure deterministic logic (no React, network, filesystem, or PDF I/O). Move I/O into src/extraction, src/integrations/cpsc, or src/composition and pass plain data in.`,
        );
      }
      if (!targetPath) continue;
      const target = getLayer(LAYERS, targetPath);
      if (!layer || !target || layer.name === target.name) continue;

      if (ISOLATED.has(layer.name) && ISOLATED.has(target.name)) {
        violations.push(
          `[BOUNDARY] ${relFile}:${line} imports "${specifier}" (${layer.name} -> ${target.name}). Root-cause fix: keep src/domain, src/extraction, src/integrations/*, and src/app isolated; route the call through src/composition, which converts between plain serializable DTOs.`,
        );
        continue;
      }
      if (INNER_LAYERS.has(layer.name)) {
        violations.push(
          `[BOUNDARY] ${relFile}:${line} imports "${specifier}" (${layer.name} -> ${target.name}). Root-cause fix: inner layers never depend on src/composition; invert the dependency by accepting the data as a parameter.`,
        );
        continue;
      }
      const isIndex =
        path.normalize(targetPath) === target.dir ||
        path.normalize(targetPath) === path.join(target.dir, "index");
      if (!isIndex) {
        violations.push(
          `[PUBLIC-API] ${relFile}:${line} deep-imports "${specifier}". Root-cause fix: import only the layer's public entrypoint (e.g. "@/domain"); export what you need from ${path.relative(ROOT, target.dir)}/index.ts so internals stay replaceable.`,
        );
      }
    }

    if (layerName === "domain" && !isTest(file)) {
      for (const rule of DOMAIN_FORBIDDEN_CALLS) {
        for (const match of code.matchAll(new RegExp(rule.regex.source, "g"))) {
          violations.push(
            `[DOMAIN-DETERMINISM] ${relFile}:${lineOf(content, match.index ?? 0)} uses ${rule.label}. Root-cause fix: domain functions must be deterministic; accept the clock, randomness, configuration, or fetched data as explicit parameters from the caller.`,
          );
        }
      }
    }

    if (layerName === "extraction" && !isTest(file)) {
      for (const match of code.matchAll(/\bfetch\s*\(/g)) {
        violations.push(
          `[EXTRACTION-NO-NETWORK] ${relFile}:${lineOf(content, match.index ?? 0)} calls fetch(). Root-cause fix: LLM providers are injected through LlmSuggestionPort; extraction code never opens network connections itself.`,
        );
      }
    }

    if (layerName === "integrations/cpsc" && !isTest(file)) {
      for (const match of content.matchAll(/https?:\/\/[^\s"'`]+/g)) {
        if (!match[0].startsWith(CPSC_HOST)) {
          violations.push(
            `[CPSC-HOST-ONLY] ${relFile}:${lineOf(content, match.index ?? 0)} references "${match[0]}". Root-cause fix: src/integrations/cpsc talks only to ${CPSC_HOST} (CPSC Product Registry API V4); CBP/ACE hosts are out of scope under 19 U.S.C. 1641 and CBP HQ Ruling H350722.`,
          );
        }
      }
    }

    if (layerName === "integrations/anthropic" && !isTest(file)) {
      for (const match of content.matchAll(/https?:\/\/[^\s"'`]+/g)) {
        if (!match[0].startsWith(ANTHROPIC_HOST)) {
          violations.push(
            `[ANTHROPIC-HOST-ONLY] ${relFile}:${lineOf(content, match.index ?? 0)} references "${match[0]}". Root-cause fix: src/integrations/anthropic sends report text only to ${ANTHROPIC_HOST} through the official SDK; never post lab reports to other hosts.`,
          );
        }
      }
    }

    if (
      (layerName === "integrations/supabase" || layerName === "integrations/anthropic") &&
      !isTest(file)
    ) {
      for (const match of code.matchAll(/\bprocess\.env\b/g)) {
        violations.push(
          `[INTEGRATION-NO-ENV] ${relFile}:${lineOf(content, match.index ?? 0)} reads process.env. Root-cause fix: integration adapters take configuration as parameters; src/composition reads the environment once (resolveAppMode) so missing keys fall back to demo mode in one place.`,
        );
      }
    }

    if (layerName === "app") {
      for (const match of code.matchAll(/\buse(?:Layout)?Effect\s*\(/g)) {
        violations.push(
          `[NO-USEEFFECT] ${relFile}:${lineOf(content, match.index ?? 0)} calls ${match[0].replace(/\s*\($/, "")}(). Root-cause fix: compute derived values during render, load data in a Server Component, or run side effects inside explicit event handlers or Server Actions.`,
        );
      }
    }

    for (const match of code.matchAll(/\b(?:it|test|describe)\.only\s*\(/g)) {
      violations.push(
        `[NO-FOCUSED-TEST] ${relFile}:${lineOf(content, match.index ?? 0)} uses ${match[0]}. Root-cause fix: remove .only so every proof gate runs; focus locally with the CLI filter instead.`,
      );
    }

    for (const comment of extractComments(content)) {
      const excuse = EXCUSE_PATTERNS.find((pattern) => pattern.regex.test(comment.text));
      if (excuse) {
        violations.push(
          `[NO-EXCUSE-COMMENT] ${relFile}:${comment.line} contains an excuse comment ("${excuse.label}"). Root-cause fix: resolve the underlying type, validation, or design issue now; suppressions and promises are never accepted.`,
        );
        continue;
      }
      if (!CFR_AUTHORITY_REGEX.test(comment.text)) {
        violations.push(
          `[COMMENT-AUTHORITY] ${relFile}:${comment.line} has a comment that cites no authority. Root-cause fix: express intent with names, types, and tests; comments are reserved for citing CFR, U.S.C., H350722, ASTM, or CPSC sources.`,
        );
      }
    }
  }
  return { files: files.length, violations };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const { files, violations } = runBoundaryChecks(process.cwd());
  if (violations.length > 0) {
    console.error("Boundary & architecture rule violations found:\n");
    for (const v of violations) console.error(`  - ${v}`);
    process.exit(1);
  }
  console.info(`PASS: boundaries-and-rules checked ${files} source files (0 violations).`);
}
