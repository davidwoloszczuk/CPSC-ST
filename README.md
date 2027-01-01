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

## Environment
Copy `.env.example` to `.env.local` (never commit it). With no variables set the app runs in **Demo Mode**: in-memory vault, synthetic fixtures, no network. Setting both `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` turns on the live vault with email magic-link sign-in; apply `supabase/migrations/*.sql` to the project first. `ANTHROPIC_API_KEY` (server-side only) turns on AI suggestions for fields the parser could not find. `CPSC_DEMO_MODE=force` keeps Demo Mode even when keys are present, which is how Playwright runs.

## Verification Gates
Run `npm run gates` (all six must print `PASS`):
- `npm run gate1`: lookup & schema proof. Ground-truth drift check, citation/exclusion codes, CSV V3 headers, and verbatim PDF quotes for API V4 constants.
- `npm run gate2`: property-based CSV hygiene. `fast-check` runs at least 1,000 adversarial cases against the CSV V3 serializer.
- `npm run gate3`: TIC PDF fixture proof. 3 synthetic lab reports, the review/sign-off flow, the PDF upload guard and upload flow, demo/live mode resolution, vault access control, and the Broker Handoff status gate + PDF.
- `npm run gate4`: legal firewall. Static scan (`scripts/gate4-legal-firewall.mjs`) plus its self-test.
- `npm run gate5`: integration contracts. CPSC API V4 (auth, throttling, polling, error codes, idempotency lock), the Supabase adapter and the Anthropic adapter against fake `fetch`, and tenant RLS isolation on PGlite.
- `npm run gate6`: `tsc --noEmit`, Biome + boundary rules, full Vitest (including the PGlite Supabase RLS proof), and the Playwright core and upload flows (`tests/e2e/`) in forced Demo Mode.

## Repository Layout
- `src/domain/`: deterministic certificate schemas, invariants, and 5-year recordkeeping types.
- `src/extraction/`: untrusted document extraction adapter contracts (`doCertify: false` always).
- `src/integrations/cpsc/`: CPSC Product Registry API v4 & Bulk CSV v3 adapter contracts.
- `src/integrations/supabase/`: the only place `@supabase/*` is imported (auth, tenant lookup, vault store).
- `src/integrations/anthropic/`: the only place `@anthropic-ai/*` is imported (optional field suggestions).
- `src/app/`: Next.js App Router workspace shell (zero `useEffect`).
- `docs/cpsc-ground-truth/`: verified official CPSC eFiling PDFs and Excel templates.
- `src/composition/`: the only module that wires layers together (review drafts, CSV export, handoff PDF, demo workspace).
- `supabase/migrations/`: Postgres schema, row-level security, and 5-year append-only vault.
- `docs/feature-map.md`: feature-to-layer ownership map.
