# ADR-0008 — Exclusion of the soil-moisture anomaly product from the public product

**Status:** Accepted (owner decision, 2026-12-17)  
**Date:** 2026-12-17  
**Related:** ADR-0002, ADR-0006; `06_DATA_SOURCES.md` §5, §12; `09_DATA_ACCESS_VALIDATION.md` §11; audit T8

## Context
The GDO soil-moisture anomaly product (code `smang`) carries conflicting licence statements: CC BY 4.0 in the product folders, in the file's `DATASET_COPYRIGHT` attribute, and in the provider configuration, but a non-commercial condition in the file's embedded `citation_statement` (`09` §11). The SPI-3 files do not show this conflict: all 72 files state CC BY 4.0 with an identical citation text (audit §2). The owner decided not to wait for the provider.

## Decision
The soil-moisture anomaly product **is excluded from the public product** until its licence conflict is resolved. This ADR is the **documentary record of the exclusion**, and an **automated guard** must prevent accidental inclusion.

## Scope of the exclusion
Public catalog, manifest, processed outputs, web application, package, and any distributed fixtures. The guard follows an **allow-list**: only the two approved product codes (`spc03`, `spa03`) may appear; any other GDO product code, including `smang` and any layer derived from it, fails the check. The European soil-moisture layer `smian` was **not evaluated** and is blocked by the same allow-list.

## Required guard (to be implemented in Phase 1; **not implemented now**)
An automated test that fails if (a) the product configuration lists a code other than the two approved ones; (b) the catalog, manifest, processed files, or interface text contain `smang` or a derived layer; or (c) a soil-moisture sample or result file exists in a tracked repository path.

## Alternatives considered
Including the product with an attribution notice despite the conflict: not adopted.

## Consequences
- Local files that contain soil-moisture data (samples and results in `/tmp`) remain untouched and outside the repository.
- Existing repository documents keep their analysis of the product as an **internal record**. They now carry a notice that the content is excluded from public distribution. **Whether soil-moisture-derived content in documents must be removed before the repository becomes public is not decided** (see `11` and the slice plan, pending decisions).
- Revisiting the exclusion requires resolving the licence conflict. No provider contact is planned.

## Open items (not decided here)
- Treatment of soil-moisture-derived content in documents at the time of any public release.
