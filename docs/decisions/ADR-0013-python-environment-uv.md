# ADR-0013 — Python 3.12 environment managed with uv; ADR-0009 condition met

**Status:** Accepted (implementation decision, 2026-12-17; reversible)  
**Date:** 2026-12-17  
**Completes:** ADR-0009 (Python 3.12 conditional on dependency validation); resolves the open part of DEC-26 (install method and locking)

## Context
ADR-0009 made Python 3.12 the initial version, conditional on validating the geospatial dependencies. The machine had only the system Python 3.9.6, no Homebrew, pyenv, or uv. The owner asked not to wait for approval on reversible technical details.

## Decision
- **uv** (Astral), installed from PyPI into an isolated tools environment at `~/.local/share/gci/uv-venv`, manages a **user-level CPython 3.12** (`~/.local/share/uv/python/`). The system Python is not modified.
- The engine's dependencies are declared in `engine/pyproject.toml` with exact pins and locked with `uv lock` (`engine/uv.lock`).
- Removal: delete `~/.local/share/gci/uv-venv` and `~/.local/share/uv/python/cpython-3.12-*`.

## Validation of ADR-0009 (re-executed on 2026-12-17, offline)
CPython **3.12.16** with numpy 2.0.2, h5py 3.14.0 (HDF5 1.14.6), shapely 2.0.7 (GEOS 3.11.4), pyshp 3.1.10:
- the synthetic aggregation test passes (5 outputs and 4 cell counts);
- the 13 stored statistics recomputed from the stored samples are **identical byte for byte** (maximum numeric difference 0).

**ADR-0009's condition is met.**

## Alternatives considered
Official python.org installer (system-wide, needs administrator rights); pyenv (needs build tooling not installed); conda (heavier). Not chosen.
