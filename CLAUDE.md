# CLAUDE.md

Rule-only contract. Static checks and tests are the source of truth; this file is the last resort.

## Before finishing, run `npm run gates` (all must PASS)
Gate 1 `npm run gate1` · Gate 2 `npm run gate2` · Gate 3 `npm run gate3` · Gate 4 `npm run gate4` · Gate 5 `npm run gate5` · Gate 6 `npm run gate6` (typecheck + lint + Playwright).

## Ground truth
- Only `docs/cpsc-ground-truth/` is authoritative. Never type a citation code, exclusion code, CSV header, API field, length limit, enum, or error code from memory.
- xlsx-derived data lives in `src/domain/ground-truth/generated/` (regenerate with `npm run ground-truth`; never hand-edit).
- PDF-derived constants carry a verbatim quote that Gate 1 verifies against `docs/cpsc-ground-truth/extracted/`.
- Rules from CPSC support tickets (not in the PDFs) live only in `src/domain/operator-verified-rules.ts`.

## Layers (enforced by `scripts/check-boundaries-and-rules.mjs`)
- `src/domain` pure logic · `src/extraction` PDF + LLM suggestions · `src/integrations/cpsc` CPSC API V4 only · `src/app` UI.
- The four layers never import each other; `src/composition` wires them through each layer's `index.ts`.
- `src/app` has no `useEffect`. Comments only when citing CFR / U.S.C. / H350722 / ASTM / CPSC.

## Legal firewall (enforced by `npm run gate4`)
- No HTSUS classification, CBP Form 5106, POA handling, ACE/ABI submission, broker per-entry fees, or `doCertify` other than `false`.
- Every export/push takes a `SignedOffCertificate` (importer approved every field).

## When you fix a recurring bug
Encode it as a lint rule, Zod constraint, or test in the same change.

## Git workflow (after commit "fix: normalize ground-truth hashing across OSes")
- Never push directly to `main`. Every change goes on a feature branch.
- Spend most of the effort (~70%) on verification and regression checks. Every bug fix adds a deterministic test, lint rule, or Playwright assertion in the same change.
- Commit and push the feature branch only after `npm run gates` exits 0 with all 6 gates PASS. Open a PR when `gh` is available.
- Merging to `main` waits for green GitHub Actions CI.
