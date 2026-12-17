# ADR-0004 — Frontend: React, TypeScript, and MapLibre GL JS

**Status:** Accepted (owner decision, 2026-12-17)  
**Date:** 2026-12-17  
**Supersedes:** the recommendation of a framework-free interface in `11_HONDURAS_EXPLORER_PLAN.md` §13 (DEC-27)  
**Related:** ADR-0003, ADR-0005, ADR-0010

## Context
The earlier plan recommended no framework and no map library as a starting point. The owner approved a different stack.

## Decision
The web application uses **React**, **TypeScript**, and **MapLibre GL JS**. It is a static application (ADR-0003).

## Alternatives considered
No framework with plain modules and canvas/SVG (`11` §13, option a); a UI framework with a map library and external basemap tiles (option b). The owner chose React, TypeScript, and MapLibre, without an external basemap (ADR-0005).

## Consequences
- MapLibre renders with WebGL, which is not accessible by itself. Every map view needs a table or text alternative (REQ-NFR-001; DEC-20).
- Each dependency must still be justified and its licence checked for compatibility with the project licence (REQ-NFR-008, DEC-12). **Licences of React, TypeScript, MapLibre GL JS, and their dependencies have not been verified.**
- The map must run without third-party requests (ADR-0005).

## Open items (not decided here)
- Build tool, development server, test runners, browser automation, linting, and the internationalization library (DEC-32 and `12_HONDURAS_2026_SLICE_PLAN.md` §9). Each is a dependency decision for the owner.
- The accessibility target (DEC-20) and browser matrix (DEC-21).
- Whether updating about 4,000 map cells on a date change is fast enough has **not been tested**.
