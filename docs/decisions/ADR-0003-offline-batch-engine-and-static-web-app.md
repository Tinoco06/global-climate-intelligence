# ADR-0003 — Offline batch engine in Python and a static web application; no API server or database

**Status:** Accepted (owner decision, 2026-12-17)  
**Date:** 2026-12-17  
**Supersedes:** the Phase 0 approval of "Backend: Python + FastAPI" (same day), and the FastAPI components proposed in `10_HONDURAS_VERTICAL_TECHNICAL_AUDIT.md` §9.2, §9.7, and §10  
**Related:** ADR-0004, ADR-0005, ADR-0006; `11_HONDURAS_EXPLORER_PLAN.md` §5

## Context
The Phase 0 request approved React + TypeScript, MapLibre GL JS, Python + FastAPI, and file-based storage without PostgreSQL, PostGIS, or Supabase. The audit proposed a FastAPI read-only service over processed files. The owner then adjusted the architecture.

Evidence: the whole Honduras data set is small (about 22 MB estimated for the full 1991–2026 history, `11` §5.3 [R]); the sources change at most every ten days; the heavy work (reading remote files, computing statistics) is naturally offline (`09` §7, audit §9.1).

## Decision
- **Python is the offline batch processing engine.** It runs on demand, not as a service.
- **The frontend is a static application** (React, TypeScript, MapLibre GL JS) that consumes **processed files and a versioned manifest**.
- **There is no FastAPI, no permanent API, and no database** in this version. Storage is files only (PostgreSQL, PostGIS, and Supabase remain excluded).
- Original and processed data stay in separate trees (ADR-0006).

## Alternatives considered
- A read-only FastAPI service over the processed files (audit §9): not adopted by the owner.
- A static application with no framework (`11` §13, DEC-27 option a): superseded by ADR-0004.
- A database for processed results: excluded.

## Consequences
- The "contracts" of the system are **file and manifest schemas**, not HTTP endpoints. The preliminary endpoint list in audit §9.7 is **superseded**; the catalog, statistics, and layer formats in audit §9.4–§9.6 remain the starting point, to be adapted to files.
- Hosting is static file hosting (decision pending, DEC-33).
- The engine and the web application communicate only through the processed files and the manifest. The manifest declares package version, coverage (`complete` or `partial`), and checksums; the interface renders coverage from it.
- There is no runtime server to secure or operate.

## Open items (not decided here)
- Package format details (typed arrays vs JSON), manifest versioning scheme, and where processed data live (DEC-28).
- Hosting and deployment (DEC-33), update cadence and revision policy (DEC-35).
