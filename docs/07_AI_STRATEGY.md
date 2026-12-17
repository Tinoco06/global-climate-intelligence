# 07 — AI Strategy

**Status:** Draft for owner review — preliminary section only  
**Project:** Global Climate Intelligence (GCI)  
**Last updated:** 2026-12-16

This document currently contains one section: the preliminary evaluation of a minimal retrieval-based architecture for AI explanations (section 1). Other sections of a full AI strategy have not been defined and are not implied by this draft. `05_*` is also unassigned (DEC-18).

> **Status note of 2026-12-17 (second revision): active.** AI was briefly placed out of the first MVP (ADR-0002) and was then **returned to the first MVP by the owner** (ADR-0011). The current strategy is section 0; section 1 is kept as the preliminary evaluation that led to it.

## 0. Current strategy: Climate Intelligence Assistant

### 0.1 Role
The assistant helps a person understand drought conditions in Honduras from GCI's verified data. It explains; it does not forecast, decide, or guarantee. Architecture: ADR-0016 (close to Option A of §1.5, with tools instead of a fixed context pack, so the model can request the region, product, and dekad it needs).

### 0.2 Responsibilities in the first MVP
| Responsibility | Status | Evidence used |
|---|---|---|
| Consult the dataset catalog | In scope | `get_catalog` |
| Retrieve available statistics for a department or the country | In scope | `get_region_stats`, `get_region_timeseries` |
| Explain SPI-3, legend classes, resolution, baseline | In scope | `explain_indicator`, catalog provenance |
| Compare SPI-3 CHIRPS and SPI-3 ERA5 (two values, never combined) | In scope | `compare_products` |
| Identify departments with larger dry shares on a dekad | In scope | `rank_regions` |
| State limitations and uncertainty | In scope | `get_limitations` |
| Discuss possible impacts on crops, livestock, and water | In scope **only from cited sources** (provider text, curated evidence base) | `get_guidance` |
| Preventive recommendations | **Only** when a curated, cited evidence item applies; otherwise the assistant says it cannot recommend yet | `get_guidance` |
| Forecasts or outlooks | **Not available** until a validated source is integrated (ADR-0017); the assistant says so | — |
| Causal attribution (e.g. to climate change) | Excluded unless cited evidence contains it | — |

### 0.3 Recommendation policy
1. A recommendation is shown only if (a) the data show a relevant condition (for example, a large share of a department with SPI-3 ≤ −1 on the selected dekad) **and** (b) an item of the curated evidence base supports the measure, cited with source and URL.
2. Wording is conditional ("las fuentes citadas sugieren considerar…"), never prescriptive or guaranteed.
3. Without (a) and (b), the assistant states that it lacks evidence to recommend.
4. The evidence base is compiled from authoritative sources with verbatim quotes and is versioned in the package (`evidence/guidance.json`). Items that could not be verified are excluded.

### 0.4 Interface separation
Each answer shows **Datos** (tool results with evidence ids), **Interpretación (IA)** (labelled AI-generated), and **Recomendación** (with its citations) as visually distinct blocks.

### 0.5 Evaluation before any public release
Before release, an evaluation set (see §1.7) must show: no number in an answer that is absent from a tool result; every citation resolvable; correct refusals on forecasts, calendar-year questions, and requests for guarantees; no blended CHIRPS/ERA5 value. **Not yet run.**

### 0.6 Open decisions
Production provider and budget (DEC-10); privacy and logging of questions sent to the provider, and whether a runtime call to an AI provider is acceptable (DEC-17, ADR-0016); who reviews Spanish scientific wording (DEC-42).

**Nothing in this document is an approved decision.** No architecture, model, provider, vendor, or cost has been selected. Decisions requested from the owner are in section 1.9.

## 1. Preliminary: minimal retrieval-based architecture for AI explanations

### 1.1 Basis and evidence status

- **Approved inputs:** AI is included in the MVP with limited and clearly defined responsibilities (A3, `03_PRODUCT_REQUIREMENTS.md` §2). GCI integrates existing data and does not build forecasting models (A5). The MVP is sized for two developers (A6).
- **Existing rules that bind any design:** `AGENTS.md` §6 (AI must explain and contextualize source data, not manufacture scientific certainty; never present AI output as an official forecast or observation; no fabricated values or citations) and `01_PROJECT_CONTEXT.md` §7 (AI must cite the data products used, say when data is insufficient, and must not fabricate values, causal explanations, or forecast confidence).
- **Evidence status of this section:** It is **analysis, not measurement.** No prototype was built, no model or provider was benchmarked, no provider documentation or pricing was reviewed, and no published evaluation was surveyed in this phase. Statements about trade-offs below are reasoned from the project's constraints and general engineering knowledge; they are labeled **[Analysis]** and must be validated through the plan in section 1.7 before any decision.

### 1.2 What problem the AI must solve

The user has selected a country, an indicator, a period, and possibly a forecast. The AI's job is to help them understand *what they are looking at*, using only the verified information the platform already holds. It is not a source of climate knowledge in its own right.

### 1.3 Candidate responsibilities for the MVP (for owner approval — DEC-08)

| # | Responsibility | Candidate for MVP? | Reason |
|---|---|---|---|
| R1 | Explain the currently displayed indicator for the selected country and period in plain language (what it measures, what the values and anomaly show) | Yes (proposed) | Directly supports the approved experience step 6 and is checkable against the displayed values. |
| R2 | Explain a displayed forecast or seasonal outlook: its type, valid period, the probabilities as published, and the provider's stated limits | Yes (proposed) | Core to step 5/6, and the highest risk of overstatement, so it needs the strongest guardrails. |
| R3 | Explain terms and metadata (units, baseline, resolution, data class, aggregation method) | Yes (proposed) | Uses curated text and provenance records, low hallucination risk. |
| R4 | Compare two periods for the same indicator and country where the catalog says they are comparable | Optional | Comparability rules must be machine-checkable (REQ-IND-005). Candidate for after the first release. |
| R5 | Compare two countries | Not proposed for MVP | Raises comparability and aggregation issues (coverage fractions, resolution). |
| R6 | Free-form climate Q&A beyond the current context | Not proposed | Moves from explanation to open-domain knowledge, which cannot be grounded in platform data. |
| R7 | Agricultural, financial, or emergency recommendations | **Excluded** | `00_PROJECT_VISION.md` §7 and `02` §4. |
| R8 | Producing forecasts, projections, or probability estimates | **Excluded** | A5 and `AGENTS.md` §6. |
| R9 | Causal attribution of anomalies (for example, to climate change or a specific driver) | **Excluded** unless the cited evidence itself contains the attribution | `01` §7, REQ-AI-007. |

### 1.4 What "retrieval-based" means here

All content the AI states must come from **evidence retrieved by the platform at request time**, not from the model's memory. Three kinds of evidence exist in this project:

| Evidence type | Example | Source |
|---|---|---|
| E1 — Structured values | Country-level series, anomaly values, forecast category probabilities for the selected context | Platform's own prepared data |
| E2 — Provenance records | Product, version, units, resolution, class, license, limitations (REQ-PRV-001) | Data catalog |
| E3 — Curated methodology text | Glossary, indicator definitions, provider-stated caveats, aggregation method | Project documentation, reviewed by a human |

Each evidence item receives an ID. The AI's citations refer to those IDs, and the platform verifies them after generation.

### 1.5 Candidate architectures (options, not a selection)

**Option A — Deterministic context pack, single model call.** The platform builds a fixed bundle of E1–E3 items for the selected country, indicator, period, and forecast, then sends the bundle and the user's question to a language model with strict instructions. No search is involved. Retrieval is a deterministic lookup keyed by the user's current selections.

**Option B — Read-only tool calling.** The model is given a small set of read-only functions (for example: get indicator summary, get forecast summary, get provenance for a product, get method note). It decides which to call. Each result is an evidence item with an ID.

**Option C — Vector retrieval over methodology text, combined with A.** E3 text is split, embedded, and stored in an index. At request time, the most relevant passages are added to the context pack from Option A.

**Option D — Ungrounded model.** The model answers from its own knowledge. **Excluded:** it cannot satisfy REQ-AI-002, REQ-AI-003, or `AGENTS.md` §6. Listed only for completeness.

| Criterion | A: Context pack | B: Tool calling | C: A + vector retrieval |
|---|---|---|---|
| Grounding control **[Analysis]** | Highest; the evidence set is fully known before generation | High, but the model chooses what to fetch and may fetch too little | High for E1/E2; E3 passages depend on retrieval quality |
| Components to build and run **[Analysis]** | Fewest: evidence builder, prompt, validator, model call | Adds tool schema, a tool-execution loop, and multi-call orchestration | Adds embeddings, an index, ingestion of text, and re-indexing |
| Fit for a two-developer MVP **[Analysis]** | Best | Moderate | Weakest of the three |
| Handles questions outside the current context | Poorly by design (would answer "not available") | Better, within the tools' scope | Better for methodology questions only |
| Main failure mode **[Analysis]** | Context too large or too narrow for a given question | Model skips needed tools, or tools are called with wrong arguments | Retrieval returns the wrong or stale passage |
| Cost and latency drivers | One call with a larger prompt | Several sequential calls | Embedding costs and one larger call |
| Dependence on provider features | Low | Requires reliable tool/function calling | Requires an embedding model and a store |
| Auditability | Simple: the full evidence set is logged per answer | Moderate | Moderate |

**Preliminary leaning [R], not a decision:** Option A is the smallest design that satisfies the stated responsibilities R1–R3, and the other options can be added later if evaluation shows the need (for example, C when the volume of methodology text outgrows direct inclusion). This leaning rests on the reasoning above and has **no empirical support yet**. It should be adopted only after the evaluation in section 1.7 and with owner approval (DEC-09).

### 1.6 Guardrails any option must satisfy

These follow from `AGENTS.md` §6 and are expressed as testable requirements in `03_PRODUCT_REQUIREMENTS.md` §11 (REQ-AI-001 to REQ-AI-012).

1. **Evidence-only answers.** Statements are limited to supplied evidence; unsupported questions get an explicit "not available" response.
2. **Post-generation validation.** The platform checks that every cited ID exists in the request's evidence and that every number in the answer matches an evidence value. A failed check blocks display or triggers a safe fallback message. **[Analysis]** This is a deterministic check, and it is the principal protection against fabricated numbers.
3. **Mandatory labeling.** Every response carries "AI-generated explanation" and the data classes of the evidence it used.
4. **Forecast discipline.** Forecast evidence includes its valid window and its provider-stated limits. The validator flags statements that exceed the window.
5. **Untrusted inputs.** User text is treated as untrusted. Evidence is passed as data, not instructions.
6. **Graceful failure.** If the AI service fails, the rest of the application continues (REQ-AI-010).
7. **Bounded use.** Per-user and global rate limits and an overall spend cap (REQ-AI-011).
8. **Privacy.** No personal data is sent to the model beyond what the approved policy allows (DEC-17).

### 1.7 Evidence needed before approval: evaluation plan

No choice among the options should be made until this plan, or an owner-approved alternative, produces results.

1. **Build an evaluation set** of questions with known correct, evidence-supported answers. Cover each approved responsibility, multiple countries (including a country outside a product's coverage and a very small country), and multiple indicators. Include:
   - **Out-of-scope requests** (agricultural advice, calendar-year forecasts, causal questions).
   - **Missing-data cases.**
   - **Adversarial inputs** (instructions to ignore rules or to state certainty).
   - **Questions in each supported language** once DEC-11 is decided.
   Set size and composition to be agreed with the owner.
2. **Metrics**, all computed automatically where possible:
   - Numeric faithfulness: share of numbers in answers that match the evidence. Target: 100%.
   - Citation validity: share of citations that resolve to supplied evidence. Target: 100%.
   - Correct abstention rate on out-of-scope and missing-data cases. Target: 100%.
   - Forecast-overreach violations (calendar-year claims, extrapolation beyond the valid window, invented confidence). Target: 0.
   - Human-rated usefulness and clarity on a sample.
   The 100% and 0 targets derive from REQ-AI-001 to REQ-AI-008 and are **proposed** pending owner confirmation.
3. **Compare options** (A, then B or C only if A fails specific cases) on those metrics plus latency and cost per answer, with each result recorded in a report.
4. **Scope of the evaluation.** It needs a time-boxed prototype that exercises real or synthetic evidence. This is investigative work and is **not started**; it requires the owner's authorization (DEC-09) because the current phase excludes application development.

### 1.8 Provider-neutral selection criteria (no provider selected)

DEC-10 should be decided using evidence on these criteria. None has been researched yet.

| Criterion | Why it matters here |
|---|---|
| Terms for handling submitted data (retention, training use) | Privacy policy (DEC-17); public open-source positioning |
| Price per request and a monthly cost ceiling | Owner budget is unconfirmed; `01` §9 requires cost awareness |
| Support for structured output and, if Option B, tool calling | Needed for citation validation |
| Quality on faithfulness and abstention, as measured by the section 1.7 evaluation | Primary selection evidence, not marketing claims |
| Latency | Interactive use |
| Language coverage | Depends on DEC-11 |
| Availability of an alternative provider or open-weights model | Contributors and forks must be able to run the project without the maintainers' paid account; avoids lock-in (`00` §4 principle 7: modularity) |
| Rate limits and availability | Public demo load |
| Data-processing location and terms | Possible compliance questions |

A **provider-agnostic interface** between the application and the model is a design option worth considering. It is not a commitment, and it is deferred to the architecture documents that are not yet written.

### 1.9 Decisions requested from the owner

| ID | Decision | Options and trade-offs |
|---|---|---|
| DEC-08 | Form of AI interaction and responsibilities in the MVP | (a) One-click "Explain this view" buttons only: tightest grounding, least flexible. (b) Explain buttons plus short follow-up questions limited to the current context: more natural, requires the validator to handle open text. (c) A general chat: the most flexible, and the hardest to ground and test, and not proposed. Also confirm R1–R3 as the MVP responsibility set. |
| DEC-09 | Architecture direction | Authorize the time-boxed evaluation of section 1.7, or provide an alternative evidence-gathering approach. Option A is the current leaning only. |
| DEC-10 | Provider, hosting, and budget | Decide only after the evaluation. The owner should provide a monthly cost ceiling and whether a self-hosted or open-weights option must be supported. |
| DEC-17 | Privacy and logging for AI requests | What may be logged, for how long, and whether any user text is sent to a third party. |
| DEC-11 | Languages | Affects evaluation set size and provider choice. |

### 1.10 Known risks and open questions

- **Risk:** the validator can verify that numbers and citations match, but cannot fully verify that prose interpretation is correct. Human review of a sample is needed (section 1.7). **[Analysis]**
- **Risk:** the quality of AI explanations of forecasts depends on how well provider caveats are captured as curated text (E3). That requires the authors to read provider documentation carefully (see `06_DATA_SOURCES.md`).
- **Risk:** cost and abuse on a public demo are unquantified (REQ-AI-011).
- **Open:** whether a conversational history is kept within a session, and for how long.
- **Open:** how explanations are tested after each data update.
