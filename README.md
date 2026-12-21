# Global Climate Intelligence

Open-source platform for climate-risk intelligence.

Global Climate Intelligence (GCI) helps identify, monitor and anticipate climate risks, starting with drought and adverse conditions in food- and livestock-producing areas. It combines scientific data, historical and geospatial analysis, validated outlooks when they exist, productive-risk assessment, and carefully grounded AI-assisted interpretation (ADR-0011).

The first vertical covers **Honduras only** (ADR-0001). The demonstration case is Choluteca and Valle, in the Dry Corridor. GCI is the main identity; the public product name is not decided yet.

## Project status

First functional slice for Honduras 2026 (see `docs/12_HONDURAS_2026_SLICE_PLAN.md` and `docs/13_RESUMPTION_STATUS.md`). The web app is a map-first observatory (ADR-0018). Its data:

- SPI-3 CHIRPS and SPI-3 ERA5 for 2026, partial, from the Copernicus Global Drought Observatory. These are **historical indicators, not forecasts**. They are shown side by side and never combined.
- A seasonal outlook for January–March 2027 from IRI (calibrated) and NMME (raw ensemble), shown separately from the observations (ADR-0017).

The assistant's AI provider is not connected yet (ADR-0016).

## Run locally

Requirements: Python 3.12 managed by [uv](https://docs.astral.sh/uv/) (ADR-0013) and Node.js with npm.

```sh
# 1. Engine: install, test, build the data package
cd engine
uv sync
uv run pytest
uv run gci-engine plan --year 2026     # verifies the provider's files (availability, ETag, licence) without reading data
uv run gci-engine fetch --year 2026    # partial extractions by HTTP Range, at most ≈220 MB (measured with 1 MiB blocks), stored in data/original/
uv run gci-engine outlook-fetch        # seasonal outlook files (IRI, NMME), stored unchanged in data/original/outlook/
uv run gci-engine build --year 2026    # builds data/processed/<package_id>/ (schema 2.0.0) and checks the audit goldens
uv run gci-engine verify ../data/processed/<package_id>   # re-checks checksums, guards and goldens
uv run gci-engine publish              # copies the package to web/public/data/

# Optional relief (ADR-0020): public-domain elevation, downloaded once (≈29 MB), served from web/public/terrain/
uv run python -m gci_engine.terrain plan      # lists the tiles and checks each tile's sources against the allow-list
uv run python -m gci_engine.terrain fetch     # stores the tiles unchanged in data/original/terrain/
uv run python -m gci_engine.terrain build     # flat sea, light smoothing, whole metres
uv run python -m gci_engine.terrain publish   # copies the latest build to web/public/terrain/
uv run python -m gci_engine.terrain verify    # re-checks the SHA-256 of every published tile

# Without downloading anything: a SYNTHETIC package (2024-2026, the last year partial), clearly labelled as such in the interface
uv run gci-engine synthetic

# 2. Web app
cd ../web
npm install
npm test
npm run dev                            # http://127.0.0.1:5180
```

`data/`, `web/public/data/` and `web/public/terrain/` are generated and never enter Git (ADR-0015, ADR-0020). Without the terrain files the map works without relief. In this setup uv lives in `~/.local/share/gci/uv-venv/bin/uv`.

### Descarga histórica

**Not authorised yet.** Downloading 1991–2025 (≈7–8.6 GB, ≈3–3.5 h in series) needs the owner's approval; the design note (`docs/research/2026-12-17-historial-1991-2025-diseno.md`, §9) recommends a 2025 pilot first. The pace defaults (1 s between requests, 10 s between files, 64 KiB blocks) are provisional until the owner approves them.

```sh
uv run gci-engine plan --years 1991-2025     # one plan-<year>.json per year + plan-summary-<utc>.json; exit 1 if a plan has
                                             # issues or the years differ in product version, licence, citation, grid or chunks
uv run gci-engine fetch --years 1991-2025 --max-gb 2 --max-minutes 60
uv run gci-engine check-revisions            # HEAD requests only: which files changed since their extraction or plan
uv run gci-engine build --years 1991-2026    # multi-year package (schema 2.0.0): stats/ and values/ per product and year
uv run gci-engine crosscheck [package_dir] --n 6   # offline: past years against the verbatim reference/validation-scripts/gci_zonal.py
```

- `fetch --years` reads one file at a time (ascending year, CHIRPS then ERA5) and refuses to start unless every year has a clean, homogeneous plan. It resumes: a file already extracted with the same ETag and a SHA-256 that matches `fetch_log.jsonl` is skipped. A file whose ETag changed since `plan` makes it plan that year again first. `--max-gb` and `--max-minutes` stop it cleanly between files, and so does the first Ctrl-C (a second one aborts); `--delay` and `--file-pause` set the pace. Exit codes: 0 complete, 1 errors, 2 refused (no clean plan, or another run holds the lock), 3 stopped by a budget or Ctrl-C (run it again to resume), 4 `--max-gb` is smaller than the next file (running it again cannot get past that file; raise `--max-gb`).
- A file that the provider rewrote after its extraction is reported, not extracted again, until the owner decides how to handle provider revisions (DEC-35). `fetch --reextract-revised` extracts it again on the owner's order: both versions are kept and their local difference (dekads, cells changed, max |Δ|, `identical`) is appended to `data/original/gdo/revisions.jsonl`.
- Every step of a run is appended to `data/original/gdo/runs/<run_id>.jsonl`. `plan`, `fetch` and `check-revisions` never run at the same time (lock `data/run/fetch.lock`).
- `build --year Y` uses the newest verified extraction of each product (by `retrieved_utc`, never by file name); `build --inputs-from <manifest.json>` rebuilds from the exact inputs of an earlier package.
- `build --years A-B` needs a verified extraction of every product for every year (it refuses and names the missing years), the same grid, product version, licence and citation in all years, and dekads 1/11/21 from 1 January. A missing dekad is listed in `missing_dates` and never filled; only the last year may end early (`year_to_date`). Years are shown side by side: no statistic between years is computed.
- `crosscheck` takes a deterministic sample of dekads from years other than 2026 (spread over the years and both products), runs the verbatim script with `python -I` on temporary `.npz` slices for Honduras and Choluteca, and passes when its M3 mean is within 1·10⁻⁶ of the package's. Exit 0 pass, 1 fail, 2 it could not run.

## Start here

1. [`AGENTS.md`](AGENTS.md)
2. [`docs/13_RESUMPTION_STATUS.md`](docs/13_RESUMPTION_STATUS.md): current state and next steps
3. [`docs/08_SYSTEM_ARCHITECTURE.md`](docs/08_SYSTEM_ARCHITECTURE.md) and [`docs/decisions/`](docs/decisions/)
4. [`docs/00_PROJECT_VISION.md`](docs/00_PROJECT_VISION.md)

## Guiding principle

Scientific integrity over impressive-looking claims. GCI must distinguish observations, historical analyses, forecasts, projections, and AI-generated explanations.
