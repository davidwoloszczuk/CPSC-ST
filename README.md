# CPSC eFiling & TIC Prep Starter

Importer-owned data-prep and 5-year recordkeeping workspace for China-to-US CPSC eFiling (`16 CFR Part 1110`), built on **Stack #1** (Next.js App Router, React, strict TypeScript, Zod, Biome, Vitest, `fast-check`, Playwright) with Lauren Tan's inverse trust pyramid.

## Scope Boundary
Enforces **19 U.S.C. § 1641** and **CBP HQ Ruling H350722**: importer-owned data preparation and recordkeeping only. No 8/10-digit HTSUS classification, CBP Form 5106, POA intermediation, ACE/ABI direct submission, broker per-entry fee splits, or `doCertify: true` defaults.

## Quick Start
```bash
npm install
npx playwright install chromium
npm run gates
npm run dev
```

## Verification Gates
Run `npm run gates` (all six must print `PASS`):
- `npm run gate1`: lookup & schema proof. Ground-truth drift check, citation/exclusion codes, CSV V3 headers, and verbatim PDF quotes for API V4 constants.
- `npm run gate2`: property-based CSV hygiene. `fast-check` runs at least 1,000 adversarial cases against the CSV V3 serializer.
- `npm run gate3`: TIC PDF fixture proof. 3 synthetic lab reports, the review/sign-off flow, and the Broker Handoff status gate + PDF.
- `npm run gate4`: legal firewall. Static scan (`scripts/gate4-legal-firewall.mjs`) plus its self-test.
- `npm run gate5`: CPSC API V4 contract. Mocked client tests for auth, throttling, polling, error codes, and the idempotency lock.
- `npm run gate6`: `tsc --noEmit`, Biome + boundary rules, full Vitest (including the PGlite Supabase RLS proof), and the Playwright core flow (`tests/e2e/core-flow.spec.ts`).

## Repository Layout
- `src/domain/`: deterministic certificate schemas, invariants, and 5-year recordkeeping types.
- `src/extraction/`: untrusted document extraction adapter contracts (`doCertify: false` always).
- `src/integrations/cpsc/`: CPSC Product Registry API v4 & Bulk CSV v3 adapter contracts.
- `src/app/`: Next.js App Router workspace shell (zero `useEffect`).
- `docs/cpsc-ground-truth/`: verified official CPSC eFiling PDFs and Excel templates.
- `src/composition/`: the only module that wires layers together (review drafts, CSV export, handoff PDF, demo workspace).
- `supabase/migrations/`: Postgres schema, row-level security, and 5-year append-only vault.
- `docs/feature-map.md`: feature-to-layer ownership map.
