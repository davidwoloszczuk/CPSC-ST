#!/usr/bin/env node
/**
 * Enforces Lauren Tan's inverse trust pyramid architecture rules:
 * 1. Zero cross-layer imports between src/domain, src/extraction, src/integrations/cpsc, and src/app.
 * 2. Zero useEffect calls inside src/app/ product code.
 * 3. Zero non-CFR excuse comments inside src/.
 *
 * Every error message names the root-cause fix so an AI coding agent fixes the design instead of suppressing the rule.
 */

import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SRC = path.join(ROOT, "src");

const LAYER_PREFIXES = [
  { name: "domain", dir: path.join(SRC, "domain") },
  { name: "extraction", dir: path.join(SRC, "extraction") },
  { name: "integrations/cpsc", dir: path.join(SRC, "integrations", "cpsc") },
  { name: "app", dir: path.join(SRC, "app") },
];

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

function getLayer(filePath) {
  const normalized = path.normalize(filePath);
  for (const layer of LAYER_PREFIXES) {
    if (normalized === layer.dir || normalized.startsWith(layer.dir + path.sep)) {
      return layer.name;
    }
  }
  return null;
}

function resolveImportTarget(fromFile, specifier) {
  if (specifier.startsWith("@/")) {
    return path.join(SRC, specifier.slice(2));
  }
  if (specifier.startsWith("./") || specifier.startsWith("../")) {
    return path.resolve(path.dirname(fromFile), specifier);
  }
  return null;
}

function extractComments(content) {
  const comments = [];
  const lineRegex = /\/\/([^\n]*)/g;
  const blockRegex = /\/\*([\s\S]*?)\*\//g;
  for (const match of content.matchAll(lineRegex)) {
    const text = match[1] ?? "";
    const line = content.slice(0, match.index ?? 0).split("\n").length;
    comments.push({ line, text });
  }
  for (const match of content.matchAll(blockRegex)) {
    const text = match[1] ?? "";
    const line = content.slice(0, match.index ?? 0).split("\n").length;
    comments.push({ line, text });
  }
  return comments;
}

const violations = [];
const files = walk(SRC);

for (const file of files) {
  const relFile = path.relative(ROOT, file);
  const content = fs.readFileSync(file, "utf8");
  const currentLayer = getLayer(file);

  // Rule 1: Cross-layer import isolation
  const importRegex = /(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?["']([^"']+)["']/g;
  for (const match of content.matchAll(importRegex)) {
    const specifier = match[1] ?? "";
    const targetPath = resolveImportTarget(file, specifier);
    if (!targetPath) continue;
    const targetLayer = getLayer(targetPath);
    if (currentLayer && targetLayer && currentLayer !== targetLayer) {
      const line = content.slice(0, match.index ?? 0).split("\n").length;
      violations.push(
        `[BOUNDARY] ${relFile}:${line} imports "${specifier}" (${currentLayer} -> ${targetLayer}). Root-cause fix: keep src/domain, src/extraction, src/integrations/cpsc, and src/app isolated; pass plain serializable DTOs through a dedicated composition entrypoint instead of importing across layers.`,
      );
    }
  }

  // Rule 2: Ban useEffect in src/app/ product code
  if (currentLayer === "app") {
    const useEffectRegex = /\buseEffect\s*\(/g;
    for (const match of content.matchAll(useEffectRegex)) {
      const line = content.slice(0, match.index ?? 0).split("\n").length;
      violations.push(
        `[NO-USEEFFECT] ${relFile}:${line} calls useEffect(). Root-cause fix: compute derived values during render, fetch data in a Server Component, or trigger side effects directly inside explicit user event handlers or Server Actions.`,
      );
    }
  }

  // Rule 3: Ban non-CFR excuse comments in src/
  for (const comment of extractComments(content)) {
    if (CFR_AUTHORITY_REGEX.test(comment.text)) continue;
    for (const pattern of EXCUSE_PATTERNS) {
      if (pattern.regex.test(comment.text)) {
        violations.push(
          `[NO-EXCUSE-COMMENT] ${relFile}:${comment.line} contains non-CFR excuse comment ("${pattern.label}"). Root-cause fix: resolve the underlying type, validation, or design issue now instead of deferring it, or cite the governing regulatory authority (CFR, U.S.C., H350722, ASTM, or CPSC) if documenting a compliance rule.`,
        );
        break;
      }
    }
  }
}

if (violations.length > 0) {
  console.error("Boundary & architecture rule violations found:\n");
  for (const v of violations) {
    console.error(`  - ${v}`);
  }
  process.exit(1);
}

console.info(`PASS: boundaries-and-rules checked ${files.length} source files (0 violations).`);
