# CPSC eFiling & TIC Prep Starter

Importer-owned data-prep and 5-year recordkeeping workspace for China-to-US CPSC eFiling (`16 CFR Part 1110`), built on **Stack #1** (Next.js App Router, React, strict TypeScript, Zod, Biome, Vitest, `fast-check`, Playwright) with Lauren Tan's inverse trust pyramid.

## Scope Boundary
Enforces **19 U.S.C. § 1641** and **CBP HQ Ruling H350722**: importer-owned data preparation and recordkeeping only. No 8/10-digit HTSUS classification, CBP Form 5106, POA intermediation, ACE/ABI direct submission, broker per-entry fee splits, or `doCertify: true` defaults.

## Quick Start
```bash
npm install
npm run check
npm run dev
```

## Verification Gates
- `npm run typecheck`: `tsc --noEmit` with `strict`, `noUncheckedIndexedAccess`, and `exactOptionalPropertyTypes`.
- `npm run lint`: Biome checks + `scripts/check-boundaries-and-rules.mjs` (cross-layer import isolation, `useEffect` ban in `src/app/`, non-CFR excuse comment ban).
- `npm test`: Vitest + `fast-check` property-based proof gates.
- `npm run gate4`: static legal-firewall scan (`scripts/gate4-legal-firewall.mjs`).
- `npm run test:e2e`: Playwright smoke test (`tests/e2e/smoke.spec.ts`).

## Repository Layout
- `src/domain/`: deterministic certificate schemas, invariants, and 5-year recordkeeping types.
- `src/extraction/`: untrusted document extraction adapter contracts (`doCertify: false` always).
- `src/integrations/cpsc/`: CPSC Product Registry API v4 & Bulk CSV v3 adapter contracts.
- `src/app/`: Next.js App Router workspace shell (zero `useEffect`).
- `docs/cpsc-ground-truth/`: verified official CPSC eFiling PDFs and Excel templates.
- `docs/feature-map.md`: feature-to-layer ownership map.
