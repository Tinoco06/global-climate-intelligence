# reference/ — preserved validation evidence (WP2)

Small, versionable evidence needed to reproduce and check the engine. Generated and downloaded data live in `data/` (not in Git).

| Folder | Content | Origin |
|---|---|---|
| `validation-scripts/` | `gci_inspect.py`, `gci_extract.py`, `gci_zonal.py`, `gci_synthetic_test.py`, copied **verbatim**. Their SHA-256 match `docs/10` §3.1. They contain the original hard-coded `/tmp/gci-scripts/` paths. They are kept as historical evidence; the maintained code is `engine/`. | Validation and audit sessions, 2026-12-17 UTC |
| `goldens/` | Zonal statistics (M1–M4) for **SPI-3 only** (`spc03` = CHIRPS, `spa03` = ERA5). `ne` = Natural Earth boundary, `gbfull`/`gbsimp` = geoBoundaries full and simplified, `cmp` = common-period sample. | `docs/09` §8.3 and `docs/10` §5 |
| `source-manifests/` | `gdo_plan_2026_verified.json` is the pre-download verification of 2026-12-16 (listing, HEAD, ETag, Last-Modified, NetCDF metadata, the licence and citation attributes inside the files). `gdo_fetch_log_2026.jsonl` records the partial extractions (URL, ETag, bytes transferred, SHA-256 of each stored extraction). `gdo_yearly_survey_*.json` is the census of the 72 yearly files. | `gci-engine plan` / `fetch`; audit |
| `SHA256SUMS` | Checksums of every file above. | — |

## What is deliberately absent
- **No soil-moisture material** (`smang` and derivatives), per ADR-0008. The audit's soil-moisture results stay outside Git.
- **No real gridded extracts.** Fixtures built from real data are pending DEC-41. Engine tests use synthetic grids.

## Attribution
The goldens are statistics derived from Copernicus EMS – Global Drought Observatory SPI-3 products. Copyright notice: (c) European Union, Joint Research Centre. Licence: CC BY 4.0. Modification: a Honduras window was extracted and area-weighted statistics were computed. Redistribution of derived products in a public repository is still subject to DEC-34.

## How the engine uses this
`engine/src/gci_engine/validate.py` (`GOLDENS`) uses the national M3 means for 2026-10-21 with the Natural Earth boundary: CHIRPS −1.0854258641263987, ERA5 −0.653922215134627. The check applies only while the provider's ETag is unchanged. The real-data run of 2026-12-16 reproduced both values within 2.2·10⁻⁷.
