# Feature Map

Each capability → owning layer → implementation → proof → gate. The Playwright smoke test
(`tests/e2e/core-flow.spec.ts`) walks the **Core Flow** below and fails on any browser console error.

## Core Flow (Gate 6 walks this)
1. `/` Importer Workspace: product families, SKUs, certificate versions, FTZ readiness (Jan 8, 2027), 48-hour grace warnings.
2. `/review/fixture-a` TIC report review: every extracted field shown with PDF page + verbatim quote; hazards listed.
3. Approve every field → sign-off → CSV Upload V3 export enabled (blocked until then).
4. `/handoff` Broker Handoff Sheet: blocked for `Awaiting Certification` / `Incomplete`, allowed for `Complete`; JSON + 1-page PDF.
5. `/feature-map` renders this document.

## Upload Flow (Gate 6 walks this in Demo Mode, `tests/e2e/upload-flow.spec.ts`)
1. `/login` explains Demo Mode when Supabase is not configured (live: email magic link, `/auth/callback`).
2. `/upload` rejects a non-PDF (magic bytes) and an encrypted PDF with a clear message, no crash.
3. A real lab report PDF becomes a draft at `/upload/<id>`: every extracted field keeps its PDF page + verbatim quote.
4. Importer-entered fields are editable, extracted fields are not; editing a value clears its approval; export stays blocked until every field is approved.

## Capabilities

| # | Capability | Layer | Implementation | Proof (test) | Gate | Authority |
|---|---|---|---|---|---|---|
| 1 | Ground-truth extraction (xlsx → JSON, exact Excel display text; PDF → text for verbatim quotes) | tooling | `tools/ground-truth/` | `tools/ground-truth/gate1.test.ts`, `tools/ground-truth/gate1-api.test.ts` | 1 | CPSC templates & code lists |
| 2 | Citation / exclusion lookup & clause resolution | domain | `src/domain/citations.ts` | `src/domain/citations.test.ts` | 1 | Citation Guidance (09/28/2026) |
| 3 | Certificate record schema (lengths, enums, dates, Latin-only, 5,000-char row) | domain | `src/domain/certificate.ts`, `src/domain/text-hygiene.ts` | `src/domain/certificate.test.ts` | 1, 2 | CSV Guide V3, API Spec V4 |
| 4 | Importer field approval & sign-off (UI: approve every field, then sign off) | domain + composition + app | `src/domain/sign-off.ts`, `src/composition/draft.ts`, `src/app/review/[fixtureId]/` | `src/domain/sign-off.test.ts`, `src/composition/review-flow.test.ts` | 3, 4 | 16 CFR Part 1110 |
| 5 | CSV Upload V3 serializer (exact headers, Lab {#} blocks, NOL exclusions, comma stripping) | domain | `src/domain/csv-v3.ts` | `src/domain/csv-v3.test.ts`, `src/domain/csv-v3.property.test.ts` | 1, 2 | CSV Guide V3 |
| 6 | 48-hour editing grace period warning | domain | `src/domain/workspace.ts` | `src/domain/workspace.test.ts` | 2 | CSV Guide V3 p.4–5 |
| 7 | Workspace & 5-year vault (families, SKUs, versions, FTZ flag; per-tenant RLS; append-only versions, sign-offs, exports) | domain + Supabase | `src/domain/workspace.ts`, `src/composition/demo-workspace.ts`, `supabase/migrations/0001_vault.sql` | `src/domain/workspace.test.ts`, `tools/supabase/rls.test.ts` (PGlite) | 6 | 16 CFR § 1110.17 |
| 8 | Broker Handoff Sheet (3 Reference IDs, status gate, exact characters) | domain + composition | `src/domain/broker-handoff.ts`, `src/composition/handoff-pdf.ts` | `src/domain/broker-handoff.test.ts`, `src/composition/handoff-pdf.test.ts` | 3, 6 | Operator-verified rules (Dec 28, 2026) |
| 9 | TIC PDF parser & hazard detector | extraction + composition | `src/extraction/tic-report-parser.ts`, `src/composition/tic-review.ts` | `src/extraction/extraction.test.ts`, `src/composition/fixtures.gate3.test.ts` | 3 | ASTM F963, 16 CFR |
| 10 | Provenance guard for LLM suggestions (verbatim quote + page; empty fields only) | extraction + composition | `src/extraction/provenance.ts`, `src/extraction/llm-port.ts`, `src/composition/upload-flow.ts` | `src/extraction/extraction.test.ts`, `src/composition/live-vault.test.ts` | 3 | — |
| 11 | ITL lab checks against a Lab Search snapshot (synthetic snapshot in demo) | domain | `src/domain/lab-accreditation.ts`, `tests/fixtures/lab-snapshot.synthetic.json` | `src/domain/lab-accreditation.test.ts` | 3 | CPSC Lab Search |
| 12 | CPSC API V4 client (11 endpoints, auth, rate limit, polling, error codes, idempotency lock) | integrations | `src/integrations/cpsc/` | `src/integrations/cpsc/*.gate5.test.ts` | 5 | API Spec V4 + ticket #26404 |
| 13 | Credential encryption at rest | integrations | `src/integrations/cpsc/credentials.ts` | `src/integrations/cpsc/client.gate5.test.ts` | 5 | — |
| 14 | Composition (DTO wiring between layers; public API `src/composition/index.ts`) | composition | `src/composition/` | `src/composition/*.test.ts` | 3 | — |
| 15 | UI routes (no `useEffect`; inputs disabled until hydrated) | app | `src/app/` | `tests/e2e/core-flow.spec.ts`, `tests/e2e/upload-flow.spec.ts` (screenshots in `test-results/core-flow/`) | 6 | CBP HQ Ruling H350722 |
| 16 | PDF upload guard (10 MB cap, `%PDF-` magic bytes, encrypted-PDF rejection, file-name and non-Latin text warnings) | domain | `src/domain/pdf-upload.ts` | `src/domain/pdf-upload.test.ts` (fast-check) | 3 | Ticket #26404 (English/Latin only) |
| 17 | Upload flow (guard → deterministic extraction → optional AI fill → draft in vault; never throws) | composition + app | `src/composition/upload-flow.ts`, `src/app/upload/` | `src/composition/live-vault.test.ts`, `tests/e2e/upload-flow.spec.ts` | 3, 6 | 16 CFR Part 1110 |
| 18 | Demo/live mode switch (missing env → Demo Mode) | composition | `src/composition/app-mode.ts`, `src/integrations/supabase/config.ts` | `src/composition/live-vault.test.ts`, `src/integrations/supabase/supabase.test.ts` | 3, 5 | — |
| 19 | Supabase auth and vault adapter (magic link, tenant lookup, drafts, `record_sign_off`, `record_export`) | integrations | `src/integrations/supabase/` | `src/integrations/supabase/supabase.test.ts` (fake fetch) | 5 | — |
| 20 | Live vault access control (anonymous → `/login?next=`, no workspace → `/onboarding`; safe `next` paths) | composition + app | `src/composition/vault-runtime.ts`, `src/middleware.ts` (session refresh only) | `src/composition/live-vault.test.ts` | 3 | — |
| 21 | Drafts, onboarding and transactional sign-off in Postgres (tenant RLS, viewers read-only, cross-tenant `DRAFT_NOT_FOUND`) | Supabase | `supabase/migrations/0002_drafts_onboarding_signoff.sql` | `tools/supabase/vault-flow.test.ts` (PGlite) | 5, 6 | 16 CFR § 1110.17 |
| 22 | Anthropic suggestion adapter (`claude-opus-5-5`, structured JSON output, server-side refusal fallbacks, injectable fetch) | integrations | `src/integrations/anthropic/` | `src/integrations/anthropic/suggestion-adapter.test.ts` | 5 | — |

## Modes
| Mode | When | Vault | Sign-in | AI suggestions |
|---|---|---|---|---|
| Demo | `NEXT_PUBLIC_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_ANON_KEY` missing, or `CPSC_DEMO_MODE=force` | In-memory (`src/composition/memory-store.ts`) | Off | Only if `ANTHROPIC_API_KEY` is set |
| Live (beta) | Both Supabase variables set | Supabase, scoped by RLS (`0001_vault.sql`, `0002_drafts_onboarding_signoff.sql`) | Email magic link | Only if `ANTHROPIC_API_KEY` is set |

## Explicitly Prohibited (blocked by Gate 4)
1. 8-digit or 10-digit HTSUS classification logic, lookups, or HTS fields.
2. CBP Form 5106 generation, validation, or submission.
3. Power of Attorney (POA) intermediation.
4. Direct ACE / ABI / CATAIR PGA Message Set transmission.
5. Broker per-entry fee splits or transaction-based customs fees.
6. Any `doCertify` value other than `false`; any export/push without importer sign-off.
