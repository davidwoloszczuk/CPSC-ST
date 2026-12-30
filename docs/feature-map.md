# Feature Map

Each capability → owning layer → implementation → proof → gate. The Playwright smoke test
(`tests/e2e/core-flow.spec.ts`) walks the **Core Flow** below and fails on any browser console error.

## Core Flow (Gate 6 walks this)
1. `/` Importer Workspace: product families, SKUs, certificate versions, FTZ readiness (Jan 8, 2027), 48-hour grace warnings.
2. `/review/fixture-a` TIC report review: every extracted field shown with PDF page + verbatim quote; hazards listed.
3. Approve every field → sign-off → CSV Upload V3 export enabled (blocked until then).
4. `/handoff` Broker Handoff Sheet: blocked for `Awaiting Certification` / `Incomplete`, allowed for `Complete`; JSON + 1-page PDF.
5. `/feature-map` renders this document.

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
| 10 | Provenance guard for LLM suggestions (verbatim quote + page; no provider wired yet) | extraction | `src/extraction/provenance.ts`, `src/extraction/llm-port.ts` | `src/extraction/extraction.test.ts` | 3 | — |
| 11 | ITL lab checks against a Lab Search snapshot (synthetic snapshot in demo) | domain | `src/domain/lab-accreditation.ts`, `tests/fixtures/lab-snapshot.synthetic.json` | `src/domain/lab-accreditation.test.ts` | 3 | CPSC Lab Search |
| 12 | CPSC API V4 client (11 endpoints, auth, rate limit, polling, error codes, idempotency lock) | integrations | `src/integrations/cpsc/` | `src/integrations/cpsc/*.gate5.test.ts` | 5 | API Spec V4 + ticket #26404 |
| 13 | Credential encryption at rest | integrations | `src/integrations/cpsc/credentials.ts` | `src/integrations/cpsc/client.gate5.test.ts` | 5 | — |
| 14 | Composition (DTO wiring between layers; public API `src/composition/index.ts`) | composition | `src/composition/` | `src/composition/*.test.ts` | 3 | — |
| 15 | UI routes (no `useEffect`; inputs disabled until hydrated) | app | `src/app/` | `tests/e2e/core-flow.spec.ts` (screenshots in `test-results/core-flow/`) | 6 | CBP HQ Ruling H350722 |

## Explicitly Prohibited (blocked by Gate 4)
1. 8-digit or 10-digit HTSUS classification logic, lookups, or HTS fields.
2. CBP Form 5106 generation, validation, or submission.
3. Power of Attorney (POA) intermediation.
4. Direct ACE / ABI / CATAIR PGA Message Set transmission.
5. Broker per-entry fee splits or transaction-based customs fees.
6. Any `doCertify` value other than `false`; any export/push without importer sign-off.
