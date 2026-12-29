# CLAUDE.md

Rule-only contract for AI coding agents working in this repository.

## Mandatory Checks (must pass before finishing)
- `npm run typecheck` — strict TypeScript (`strict: true`, `noUncheckedIndexedAccess: true`)
- `npm run lint` — Biome formatting/lint + `scripts/check-boundaries-and-rules.mjs`
- `npm test` — Vitest unit tests + `fast-check` property-based proof gates
- `npm run gate4` — static legal-firewall check (`scripts/gate4-legal-firewall.mjs`)
- `npm run test:e2e` — Playwright smoke test against local Next.js dev server

## Architecture Rules (enforced by `scripts/check-boundaries-and-rules.mjs`)
- No cross-layer imports between `src/domain`, `src/extraction`, `src/integrations/cpsc`, and `src/app`.
- No `useEffect` in `src/app/` product code.
- No non-CFR excuse comments (`TODO`, `FIXME`, `HACK`, `workaround`, `assume`, `eslint-disable`, `@ts-ignore`, `@ts-expect-error`, `biome-ignore`). Comments explaining a regulatory constraint must cite the governing authority (`CFR`, `U.S.C.`, `H350722`, `ASTM`, or `CPSC`).

## Legal & Scope Firewall (enforced by `scripts/gate4-legal-firewall.mjs`)
- Importer-owned data-prep and 5-year recordkeeping workspace only (19 U.S.C. § 1641, CBP HQ Ruling H350722, 16 CFR Part 1110).
- Do NOT implement: 8/10-digit HTSUS classification, CBP Form 5106, POA intermediation, ACE/ABI direct submission, broker per-entry fee splits, or `doCertify: true` defaults.

## Ground-Truth Sources
- Primary CPSC specifications live in `docs/cpsc-ground-truth/`.
- Layer ownership is mapped in `docs/feature-map.md`.
