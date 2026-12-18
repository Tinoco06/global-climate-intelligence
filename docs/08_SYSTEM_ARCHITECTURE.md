# 08 — System Architecture

**Status:** Draft for owner review — describes the architecture implemented in the repository  
**Project:** Global Climate Intelligence (GCI)  
**Last updated:** 2026-12-17

GCI has two parts that communicate only through files: the **Climate Data Engine** (offline Python batch processing) and the **web application** (static React/TypeScript/MapLibre). Decisions: ADR-0003, ADR-0004, ADR-0005, ADR-0006, ADR-0012 to ADR-0016, ADR-0019 and ADR-0020.

```text
Provider's public files (Copernicus GDO, HTTPS + Range)        Natural Earth (public domain)
            │  plan → fetch (throttled, ETag-aware)                    │ download once
            ▼                                                          ▼
   ┌─────────────────────── Climate Data Engine (Python 3.12, CLI) ─────────────────────┐
   │ sources → extract → zonal (M3) → validate → package → publish                      │
   └───────────┬──────────────────────────────────────────────┬─────────────────────────┘
               ▼                                              ▼
   data/original/  (append-only, not in Git)        data/processed/<package_id>/  (not in Git)
   partial extractions (.nc) + boundary archives      manifest, catalog, stats, cells, values,
                                                      boundaries, evidence base
                                                              │ publish (copy)
                                                              ▼
                                                   web/public/data/  (not in Git)
                                                              │ static files, same origin
                                                              ▼
   ┌──────────────── Web application (React + TypeScript + Vite + MapLibre GL JS) ───────┐
   │ data loader (checksums) · map · drought explorer · territorial view · comparison     │
   │ provenance & limitations · assistant (evidence tools + optional AI provider)         │
   └──────────────────────────────────────────────────────────────┬──────────────────────┘
                                                                  │ only when AI is enabled
                                                                  ▼
                                    local dev proxy (Vite plugin) → AI provider (ADR-0016)
```

## 1. Repository layout

```text
engine/      Python package `gci_engine`, CLI `gci-engine`, tests (pytest), pyproject.toml, uv.lock
web/         Vite + React + TypeScript app; src/, tests (Vitest); dev/assistant-proxy.ts
docs/        documentation; docs/decisions/ ADRs
data/        NOT in Git: original/, processed/, cache/
```

## 2. Climate Data Engine

| Module | Responsibility |
|---|---|
| `config.py` | Product **allow-list** (`spc03`, `spa03`; ADR-0008), provider folders and versions, boundary sources, paths |
| `rangeio.py` | HTTP Range reader: retries with backoff, a delay between requests, `If-Range` with the `ETag` captured at open (a changed file aborts the read), bounded block cache, descriptive User-Agent |
| `sources.py` | Lists the provider's folders, selects the yearly file, reads `HEAD` metadata |
| `extract.py` | Reads the Honduras window for every dekad of a yearly file and writes a **partial extraction** (NetCDF-4/HDF5) with provenance attributes (ADR-0006) |
| `boundaries.py` | Natural Earth admin-0 (Honduras) and admin-1 (18 departments): load, validate, export |
| `zonal.py` | Exact cell-overlap weights × spherical cell area, computed once per grid and region; statistics per dekad (M3, provisional, DEC-05) |
| `validate.py` | Dekad sequence (1st/11th/21st), counts, value ranges, mask consistency, allow-list guard, golden values |
| `package.py` | Writes the package (ADR-0015) with SHA-256 checksums |
| `cli.py` | `plan`, `fetch`, `build`, `verify`, `publish`, `all` |

**Determinism:** the same extractions and configuration produce byte-identical package files. Timestamps live only in the manifest.

## 3. Static package (contract between engine and web app)

`manifest.json` (schema, package id, engine version, creation time, coverage per product, SHA-256 per file) · `catalog.json` (products, regions, legend, provenance, licence, limitations) · `stats/<product>.json` · `cells/<product>.geojson` · `values/<product>_<year>.json` · `boundaries.geojson` · `evidence/guidance.json` (curated, cited evidence base for recommendations, when present). Field definitions: ADR-0015.

**Coverage:** each product declares `coverage_status`. With only 2026 processed, the status is **`partial`**, and the interface says so.

## 4. Web application

| Area | Responsibility |
|---|---|
| `data/` | Load the manifest and verify SHA-256 of each file it reads (Web Crypto); typed access |
| `map/` | MapLibre with a local style and a WebGL 2 climate layer clipped to Honduras, smooth or native grid (ADR-0019); optional relief from local terrain tiles, each checked by SHA-256 (ADR-0020); no external sources, no glyphs |
| `features/explorer` | Product selection, dekad selection, legend, cell layer, region statistics, class distribution, time series |
| `features/territory` | Department view with Choluteca and Valle as the demonstration case; full-cell equivalents and coarse-resolution warnings |
| `features/compare` | SPI-3 CHIRPS and SPI-3 ERA5 side by side on the common period; never combined |
| `features/provenance` | Sources, versions, `ETag`, dates, baseline and its source, licence, limitations |
| `features/assistant` | Evidence tools ("Datos"), optional AI interpretation, recommendations only with cited evidence |
| `features/outlook` | Climate outlook status and the integration route (ADR-0017) |
| `i18n/` | Spanish dictionary (ADR-0010) |

## 5. Assistant runtime (ADR-0016)

- `AssistantProvider` interface; tool loop in the browser; tools = the evidence functions.
- **Reference adapter:** Anthropic Messages API, official SDK, model `claude-opus-5-5`, called only through the **dev proxy** `POST /api/assistant/messages`, which holds credentials server-side. `GET /api/assistant/status` reports whether credentials are configured.
- Without credentials, or in a static build without a proxy, the panel reports that AI is not configured; the evidence cards still work.

## 6. Running locally

```sh
# engine (Python 3.12 via uv, ADR-0013)
cd engine && uv sync && uv run gci-engine all --year 2026    # downloads ≈ 200–260 MB of partial extractions, builds and publishes
uv run pytest
# web
cd web && npm install && npm run dev      # http://127.0.0.1:5180 (5173 is taken on the owner’s machine)
npm test && npm run build
```

## 7. Testing

Engine: unit tests for aggregation (synthetic, hand-calculated), dekad validation, the allow-list guard, deterministic packaging, and golden values when real extractions exist. Web: Vitest for data utilities, legend classification, common-period logic, manifest checks, the soil-moisture guard, and assistant evidence tools. Visual checks: the app is launched and inspected in a real browser (see `12_HONDURAS_2026_SLICE_PLAN.md` §14 for the latest results).
