# ADR-0001 — The first MVP covers Honduras only

**Status:** Accepted (owner decision, 2026-12-17)  
**Date:** 2026-12-17  
**Supersedes:** decision **A1** (global geographic coverage from the first MVP), recorded in `03_PRODUCT_REQUIREMENTS.md` §2, for the first MVP  
**Related:** ADR-0002, ADR-0005, ADR-0007; `10_HONDURAS_VERTICAL_TECHNICAL_AUDIT.md` §12 (Q1)

## Context
On 2026-12-16 the owner approved global geographic coverage from the first MVP, subject to each source's coverage (A1). Later the owner defined the first functional vertical as *Honduras Climate Explorer*. The Phase 0 audit found that the two positions conflict: requirements and acceptance criteria in `03` and `04` assume a global map with every country selectable (REQ-UX-001, REQ-GEO-001, goal G1, AC-01).

Evidence relevant to the choice: the validated products have different coverage (SPI-3 CHIRPS spans ±60° latitude; SPI-3 ERA5 is global), and the method sensitivity was measured for Honduras only (`09` §8.3, audit §5).

## Decision
The **first MVP covers Honduras only**. This replaces A1 for the first MVP.

## Alternatives considered
- Keep A1 (global from the first MVP): rejected by the owner.
- Honduras first, then expand: this is the adopted direction for the first MVP. **Whether and when other countries or global coverage return is not decided here.**

## Consequences
- Requirements and acceptance criteria written for all countries (for example REQ-UX-001, REQ-UX-002, REQ-GEO-001, REQ-GEO-003, REQ-GEO-004, REQ-IND-004, goal G1, AC-01) apply to Honduras only in the first MVP. `03` and `04` carry an explicit applicability note; the original wording is kept.
- No other country is added until the Honduras slice is validated.
- Findings about method sensitivity (`09` §8.3) must not be generalized to other countries.

## Open items (not decided here)
- Whether the initial map view shows only Honduras or also other countries as non-selectable context (see ADR-0005).
