# Gate 3 Synthetic TIC Lab PDF Fixtures

Synthetic, non-actual English lab reports generated with ReportLab for automated Gate 3 extraction and domain-invariant testing. None of these PDFs represent real laboratory test results or real CPSC certificates.

| Fixture File | Pages | Intentional Traps for Gate 3 Testing |
| :--- | ---: | :--- |
| `fixture-a-multi-sku-eurofins-addendum.pdf` | 3 | Multi-SKU / color variants (`SKU-BS-101-RED`, `BLU`, `GRN`) in one PDF; superseding addendum report number (`EFSH26091234-CG-01-R1` replacing `EFSH26091234-CG-01`); 4 distinct dates (Submission, Test Performance, Original Issue, Addendum Issue); composite chemical rows (`A1+A2+A3`, `A4+A6`) referencing a separate Component Breakdown table; terse ASTM F963-23 mechanical table (`P` / `F` / `NA` / `NC`). |
| `fixture-b-asterisk-screening-retest.pdf` | 2 | Asterisk-flagged total chromium screening exceedances (`127*`, `234*`, `150*` mg/kg) with footnote stating screening is inconclusive and NOT a final failure; subsequent soluble migrated elements confirmation retest table dated 6 days later (`2026-09-14`) passing below the 60 mg/kg limit (`< 5`, `8.4`, `11.2` mg/kg). |
| `fixture-c-mixed-us-canada-trading-company.pdf` | 2 | Mixed US (`CPSIA`, `16 CFR 1303`, `16 CFR 1250 / ASTM F963-23`) + non-US (`Canada SOR/2011-17`, `EN 71-1:2014+A1:2018`) citations that must not bleed into US CPC citations; `Applicant != Manufacturer` (trading company vs. Dongguan factory); deliberate status trap (`Awaiting Certification`, `doCertify: false`); Reference IDs with punctuation/spacing (`TUV-SZ / 2026-09 (Rev. A)`, `PO #2026-US-0441 / Lot 3B`, `REG-101.A — 2026`, `YS-204B (Red/Natural)`). |
