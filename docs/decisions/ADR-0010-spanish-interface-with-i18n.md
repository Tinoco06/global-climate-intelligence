# ADR-0010 — Spanish interface, prepared for internationalization

**Status:** Accepted (owner decision, 2026-12-17)  
**Date:** 2026-12-17  
**Resolves:** DEC-25; resolves DEC-11 for the first MVP  
**Related:** ADR-0004; `03_PRODUCT_REQUIREMENTS.md` REQ-NFR-015

## Context
Interface languages were undecided (DEC-11). Scientific wording, limitations, and provenance text must be accurate in whatever language is shown.

## Decision
The interface is **in Spanish initially**, and **prepared for internationalization**.

## Alternatives considered
English; bilingual from the start. Not adopted.

## Consequences
- All user-facing text, including limitations and provenance wording, lives in locale resources and not in code.
- Adding a language later requires translation and a scientific wording review for that language.
- The audience (DEC-01) remains undecided; this ADR does not define it.

## Open items (not decided here)
- Who reviews the Spanish scientific wording.
- The internationalization library (a dependency decision).
