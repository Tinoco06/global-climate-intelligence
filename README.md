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
uv run gci-engine fetch --year 2026    # partial extractions by HTTP Range, ≈220 MB transferred, stored in data/original/
uv run gci-engine outlook-fetch        # seasonal outlook files (IRI, NMME), stored unchanged in data/original/outlook/
uv run gci-engine build --year 2026    # builds data/processed/<package_id>/ and checks the audit goldens
uv run gci-engine verify ../data/processed/<package_id>   # re-checks checksums, guards and goldens
uv run gci-engine publish              # copies the package to web/public/data/

# Optional relief (ADR-0020): public-domain elevation, downloaded once (≈29 MB), served from web/public/terrain/
uv run python -m gci_engine.terrain plan      # lists the tiles and checks each tile's sources against the allow-list
uv run python -m gci_engine.terrain fetch     # stores the tiles unchanged in data/original/terrain/
uv run python -m gci_engine.terrain build     # flat sea, light smoothing, whole metres
uv run python -m gci_engine.terrain publish   # copies the latest build to web/public/terrain/
uv run python -m gci_engine.terrain verify    # re-checks the SHA-256 of every published tile

# Without downloading anything: a SYNTHETIC package, clearly labelled as such in the interface
uv run gci-engine synthetic

# 2. Web app
cd ../web
npm install
npm test
npm run dev                            # http://127.0.0.1:5180
```

`data/`, `web/public/data/` and `web/public/terrain/` are generated and never enter Git (ADR-0015, ADR-0020). Without the terrain files the map works without relief. In this setup uv lives in `~/.local/share/gci/uv-venv/bin/uv`.

## Start here

1. [`AGENTS.md`](AGENTS.md)
2. [`docs/13_RESUMPTION_STATUS.md`](docs/13_RESUMPTION_STATUS.md): current state and next steps
3. [`docs/08_SYSTEM_ARCHITECTURE.md`](docs/08_SYSTEM_ARCHITECTURE.md) and [`docs/decisions/`](docs/decisions/)
4. [`docs/00_PROJECT_VISION.md`](docs/00_PROJECT_VISION.md)

## Guiding principle

Scientific integrity over impressive-looking claims. GCI must distinguish observations, historical analyses, forecasts, projections, and AI-generated explanations.
