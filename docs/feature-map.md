# Feature Map

Maps every permitted capability to its owning layer and governing CPSC/CBP authority.

| Capability | Layer | Authority | Out-of-Scope Guardrail |
| :--- | :--- | :--- | :--- |
| CPC / GCC schema validation & version ID invariants | `src/domain/` | 16 CFR Part 1110 | No `doCertify: true` defaults; human importer certifies |
| 5-year recordkeeping metadata & retention date math | `src/domain/` | 16 CFR § 1110.17 | Read-only export; no broker record takeover |
| Citation & testing-exclusion reference modeling | `src/domain/` | CPSC Citation Guidance v3 | Reference codes only; no 8/10-digit HTSUS classification |
| Lab report / invoice / packing list candidate parsing | `src/extraction/` | Importer prep workflow | Output tagged untrusted candidate (`doCertify: false`) |
| CPSC Product Registry API v4 draft payload builder | `src/integrations/cpsc/` | eFiling API Specs V4 | Draft payload only; no ABI/ACE transmission |
| Bulk CSV Upload v3 row formatting | `src/integrations/cpsc/` | User Guide CSV Upload V3 | Importer uploads via own CPSC Product Registry login |
| Importer review & recordkeeping UI shell | `src/app/` | CBP HQ Ruling H350722 | Zero `useEffect`; no Form 5106, POA, or fee-split flows |

## Explicitly Prohibited (Blocked by Gate 4)
1. 8-digit or 10-digit HTSUS classification logic or lookup classifiers.
2. CBP Form 5106 generation, validation, or submission.
3. Power of Attorney (POA) intermediation or brokering.
4. Direct ACE / ABI / CATAIR PGA Message Set transmission to CBP.
5. Broker per-entry fee splits or transaction-based customs brokerage fees.
6. Automatic `doCertify: true` defaults on any certificate or import payload.
