# ADR-0016 — Climate Intelligence Assistant: evidence tools over the static package and a decoupled AI provider

**Status:** Accepted (implementation decision under ADR-0011, 2026-12-17; reversible). **The production AI provider, budget, and privacy policy remain owner decisions (DEC-10, DEC-17).**  
**Date:** 2026-12-17  
**Related:** ADR-0003, ADR-0005, ADR-0011, ADR-0015; `07_AI_STRATEGY.md`; `08_SYSTEM_ARCHITECTURE.md`

## Context
The owner requires an assistant that consults the dataset catalog, retrieves available statistics, explains indicators, compares SPI-3 CHIRPS and SPI-3 ERA5, explains anomalies, recognizes limitations and uncertainty, answers questions about climate risk in Honduras, and gives preventive recommendations **only** with sufficient evidence. It must never fabricate statistics or forecasts. It must distinguish data from interpretation and recommendation. If no AI provider is configured, it must not pretend to work. No API key may enter the repository.

Constraints: static application, no permanent API (ADR-0003); the interface must not call **data** providers at runtime (ADR-0005).

## Decision
1. **Evidence layer (always available, deterministic, no AI):** typed functions over the loaded static package: `get_catalog`, `list_regions`, `get_region_stats` (product, region, dekad), `get_region_timeseries`, `compare_products` (region, dekad; returns the two values separately), `rank_regions` (product, dekad, by share of area ≤ −1), `explain_indicator`, and `get_limitations`. Every result carries **evidence ids** (product, region, dekad, file, checksum). Users can call these directly from the assistant panel as **"Datos"** cards, without AI.
2. **AI layer (optional):** a provider-agnostic interface (`AssistantProvider`) runs a manual tool-use loop in the browser. The model only sees evidence through the tools above. The **reference adapter** uses the **Anthropic Messages API** through the official TypeScript SDK, model `claude-opus-5-5`, called by a **local development proxy** (a Vite dev-server plugin). The proxy reads credentials **server-side** (`ANTHROPIC_API_KEY`, or the `ant auth login` profile when enabled); the browser never holds a key. In a static production build there is no proxy, so the assistant reports that AI is not configured until a deployment endpoint is approved.
3. **Unconfigured state:** the panel says plainly that the AI provider is not configured and how to configure it. The evidence cards keep working. No simulated replies.
4. **Answer structure in the interface:** **Datos** (tool results with evidence ids), **Interpretación (IA)** (model text, labelled AI-generated), and **Recomendación** (only when backed by an item of the curated, cited evidence base; otherwise the assistant states that it cannot recommend yet).
5. **Rules in the system prompt** follow `AGENTS.md` §6 and `03` §11: no number that is not in a tool result, no forecast (none is integrated yet), no causal attribution without cited evidence, no calendar-year claims, admit missing data, never promise that a recommendation avoids losses.

## Alternatives considered
- **Managed Agents** (Anthropic-hosted agent loop and sandbox): not chosen now. The tools operate on data already loaded in the browser, the provider is not selected (DEC-10), and session history is kept by the platform until deleted (DEC-17). It remains an option for a hosted deployment.
- Calling the provider directly from the browser with a user-supplied key: rejected (key exposure).
- A permanent backend: excluded by ADR-0003.
- A fake or scripted assistant: rejected by the owner.

## Consequences and open points
- **Tension to confirm:** when AI is enabled, the user's question and the tool results are sent to the AI provider. That is an external request at runtime, although never to a **data** provider. The owner must confirm that this is acceptable, or choose a local model (DEC-17, DEC-10).
- Recommendations need the curated evidence base (`07` §3). Without it, the assistant does not recommend.
- An evaluation set (`07` §5) is required before any public release.
