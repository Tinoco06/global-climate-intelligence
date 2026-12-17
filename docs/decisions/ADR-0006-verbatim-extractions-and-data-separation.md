# ADR-0006 — Keep verbatim extractions, not complete NetCDF files; separate original and processed data

**Status:** Accepted (owner decision, 2026-12-17)  
**Date:** 2026-12-17  
**Related:** ADR-0003, ADR-0008; `09_DATA_ACCESS_VALIDATION.md` §7, §10; audit §2, §8, §9.3

## Context
The validation read small windows of remote NetCDF files by HTTP Range requests. **No original NetCDF file is stored anywhere**; only verbatim extracts and derived results exist (audit §2.1). The Phase 0 request required original and processed data to remain separate. The complete yearly files of the two SPI-3 products total about 24 GB (CHIRPS 19.6 GB, ERA5 4.0 GB), whereas the needed windows total about 75 MB when stored (audit §9.3 [R]).

The provider rewrites files in place, including past years (`09` §10, audit RP2), so exact bytes may not be obtainable again.

## Decision
1. **Keep the verbatim extractions necessary to reproduce the results.** **Do not download the complete global NetCDF files** (about 24 GB).
2. **Document that these are partial extractions, not complete original files.** Every extract carries this statement in its metadata and in the documentation.
3. **Original and processed data remain separate.** The original tree holds extracts and their source metadata, append-only; the processed tree is rebuildable from it and never writes into it.
4. Every extract records its source URL, `ETag`, `Last-Modified`, byte range information, and retrieval time. (The earlier samples did not record the `ETag`; audit T2.)

## Alternatives considered
Keeping the complete yearly NetCDF files (about 24 GB for SPI-3 alone, more provider load): rejected by the owner.

## Consequences
- Reproducibility rests on stored extracts and provenance, not on re-downloading.
- The historical backfill (about 7–8 GB of transfer) **has not started** and is not authorized by this ADR; the 2026 slice comes first (`12_HONDURAS_2026_SLICE_PLAN.md`).
- Original and processed trees are not committed to Git by default. What is committed is defined in the slice plan (§8) and the fixture policy stays open.

## Open items (not decided here)
- File format of the extracts (NetCDF-4, NumPy archive, or another).
- Whether small real-data fixtures are committed, given the licence-risk acceptance still pending (DEC-34).
- Authorization of the 1991–2025 backfill (DEC-29, next stage).
