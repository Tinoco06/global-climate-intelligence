# ADR-0014 — Frontend toolchain: Vite and Vitest; no chart, UI-kit, or i18n libraries

**Status:** Accepted (Vite named by the owner on 2026-12-17; the rest is an implementation decision, reversible)  
**Date:** 2026-12-17  
**Related:** ADR-0004, ADR-0005, ADR-0010; resolves DEC-38 and the frontend part of DEC-32

## Decision
- **Build and dev server:** Vite with the React + TypeScript template.
- **Map:** MapLibre GL JS, local style only (ADR-0005).
- **Tests:** Vitest for unit tests of data logic, the assistant's evidence tools, and guards.
- **Charts:** small hand-written SVG components (a few series of at most ~36 points per year do not justify a charting dependency).
- **Styles:** hand-written CSS with design tokens; no UI kit.
- **Internationalization:** a small typed dictionary module (Spanish first, ADR-0010); no i18n library.
- **Browser automation:** not added now. Visual checks use Claude Code's built-in `run` skill; a browser-automation dependency can be added later if needed.

## Consequences
- Fewer dependencies to audit (REQ-NFR-008). The licences of every installed package are checked in the validation phase.
- If charts grow in complexity, a charting library can replace the SVG components behind the same props.
