# ADR-0009 — Python 3.12 as the initial version, conditional on dependency validation

**Status:** Accepted (owner decision, 2026-12-17). **The validation condition was met on 2026-12-17 (see ADR-0013).**  
**Date:** 2026-12-17  
**Resolves partly:** DEC-26  
**Related:** ADR-0003; audit §3.3, §8 (RP6)

## Context
The only interpreter on the development machine is the system Python 3.9.6, used for the validation (numpy 2.0.2, h5py 3.14.0 with HDF5 1.14.6, shapely 2.0.7 with GEOS 3.11.4, pyshp 3.1.10). The support status of Python 3.9 was not verified. Python 3.12 is not installed.

## Decision
**Python 3.12 is the initial version of the engine**, **provided the geospatial dependencies are validated on it first.**

## Validation status
- **Re-executed on 2026-12-17 (availability only):** PyPI lists wheels for CPython 3.12 on macOS arm64 (this machine's architecture) for numpy 2.0.2 (two wheels), h5py 3.14.0, and shapely 2.0.7; pyshp 3.1.10 is pure Python. All declare `requires_python` at or below 3.9.
- **Pending (the actual condition):** install Python 3.12; install the pinned dependencies; run the synthetic test and reproduce the stored statistics and golden values on it; record versions.
- **Pending decision:** how Python 3.12 is installed on this machine, and the lock mechanism for pinning.

## Alternatives considered
Keeping Python 3.9.6: not adopted. Other interpreters were not evaluated.

## Consequences
- The engine is not built on Python 3.9.6.
- If the validation fails, this ADR is revisited before any engine code is written.
- Installing Python 3.12 changes the development machine and needs the owner's confirmation of the method.
