# 04 — MVP Scope

**Status:** Draft for owner review  
**Project:** Global Climate Intelligence (GCI)  
**Last updated:** 2026-12-17 (revision note added; original text of 2026-12-16 retained)

This document defines what the first public MVP includes and excludes. It builds on the owner-approved decisions of 2026-12-16 (recorded in `03_PRODUCT_REQUIREMENTS.md` §2 as A1–A6 and the approved experience **E**). Requirements are in `03_PRODUCT_REQUIREMENTS.md`, data evidence is in `06_DATA_SOURCES.md`, and the AI evaluation is in `07_AI_STRATEGY.md`.

**What is approved and what is proposed.** Items marked **[Approved]** come directly from the owner's decisions. Items marked **[P]** are proposals by the document author. Items marked **[R]** are recommendations backed by the evidence in `06`. **Nothing marked [P] or [R] is approved until the owner confirms it** (see the decision register, §10).

> **Revision of 2026-12-17 — the first MVP is the Honduras vertical.** The owner's decisions of 2026-12-17 are recorded in `decisions/` (ADR-0001 to ADR-0010). They change how this document is read for the **first MVP**; the original text below is kept unchanged as the record of what was proposed on 2026-12-16.
>
> | Section | How to read it for the first MVP |
> |---|---|
> | Goals | **G1:** Honduras only, not "any country" (ADR-0001). **G2:** the indicators are **SPI-3 CHIRPS and SPI-3 ERA5**, shown side by side, never combined (ADR-0002); anomalies and baselines are those **declared by the provider**. **G3 (forecasts) and G5 (AI): deferred** (ADR-0002). G4 and G6 are unchanged. G7 (agriculture) is not specifically served by the first vertical, which contains only SPI-3. |
> | Modules (§3) | **M4 (seasonal outlook) and M6 (AI): deferred.** M1 applies to Honduras. M7 (data preparation) is realized as an **offline Python batch engine** (ADR-0003). There is **no API server or database**. |
> | Data dependencies (§4) | **Options A and B in §4.2 (ERA5-Land, C3S, CHIRPS direct) are not adopted for the first MVP;** they remain candidates for later. The first MVP uses the two GDO SPI-3 products (`09_DATA_ACCESS_VALIDATION.md`). |
> | Exclusions (§5) | Additionally excluded: **other countries, NDVI, any additional indicator, and the soil-moisture anomaly** (ADR-0002, ADR-0008). |
> | Journeys (§6) | UJ-1 steps 5–6 (forecast, AI) and UJ-3 (forecast) are **deferred**. UJ-2 applies as covered-area reporting for Honduras. UJ-4 concerns the static package (missing or stale data), not an AI or API failure. UJ-5 is unchanged. The agriculture example scenario in §6 mentions soil-moisture indicators; **soil moisture is not part of the first MVP** (ADR-0002, ADR-0008). |
> | Acceptance criteria (§7) | AC-01 applies to Honduras only; **AC-03 (forecast separation) and AC-05 (AI evaluation) are deferred.** The criteria of the 2026 slice are in `12_HONDURAS_2026_SLICE_PLAN.md` §10. |
> | Decision register (§10) | The resolution status of every decision is in **§10.1**. |

> **Second revision of 2026-12-17 — reoriented first MVP (ADR-0011).** This revision supersedes the rows above that defer forecasts and AI.
>
> | Area | First MVP |
> |---|---|
> | Purpose | Drought and adverse-climate risk intelligence for food- and livestock-producing zones; demonstration case Choluteca and Valle |
> | Capabilities | Map of Honduras; departments (ADR-0012); SPI-3 CHIRPS and SPI-3 ERA5 side by side; comparison with the historical record (via the SPI's baseline); anomalies and potentially affected departments; temporal evolution; outlooks **when a validated source exists** (ADR-0017); impacts and recommendations **only from cited evidence** (`07` §0.3); AI assistant (ADR-0016) |
> | Modules | M1 map; M2 indicators; M3 history and anomalies; **M4 outlook (conditional)**; M5 provenance; **M6 assistant (active)**; M7 Climate Data Engine; M8 repository; plus a territorial view (departments) |
> | Historical context (2026-12-19) | Cross-year compendium: the 1991–2025 band and the position of the last year as counts (ADR-0024). ENSO analog years from the RONI of NOAA CPC, as history and not a forecast (ADR-0025) |
> | Architecture | Python 3.12 engine (ADR-0013), static React/TypeScript/Vite/MapLibre app (ADR-0014), files only (ADR-0015), no database, no permanent API, no external basemap |
> | Data coverage now | **2026 only (partial)**; the 1991–2025 backfill is not authorized |

## 1. Scope principles

1. The MVP shall deliver the approved journey end to end at minimum useful depth, and not a broad platform **[Approved: A2, A6]**.
2. It shall use existing datasets and forecast products only **[Approved: A5]**.
3. It shall be maintainable by two developers **[Approved: A6]**. A feature is not included because it is technically possible; it must serve the approved journey (owner instruction, 2026-12-16).
4. Scientific integrity takes priority over visual impressiveness (`README.md`, `AGENTS.md` §6).
5. Team capacity, budget, and target date are **unknown** (DEC-14). No schedule or effort estimate is given in this document.

## 2. MVP goals

| ID | Goal | Basis |
|---|---|---|
| G1 | A user can open a global interactive map, select any country, and reach a country view without an account. | Approved: A1, A2 |
| G2 | The country view presents a small, verified set of climate indicators with historical series and anomalies against a documented baseline. | Approved: A2 |
| G3 | The country view presents available seasonal forecast information from an existing provider, clearly separated from historical data and never framed as a calendar-year forecast. | Approved: A2, A5; owner instruction |
| G4 | Every displayed value is traceable to its source, version, units, resolution, data class, and limitations. | `AGENTS.md` §6; `02` §3 |
| G5 | AI-assisted explanations, limited to a small approved set of responsibilities, are grounded in the data shown and cite their evidence. | Approved: A3 |
| G6 | The repository is understandable and reproducible for external contributors. | `00` §5; `02` §3 |
| G7 | The MVP supports agriculture as a priority use case while staying a general climate platform. | Approved: A4 |

## 3. Included modules

Every module is **[Approved]** at the level of the journey step it serves. The depth within each module is **[P]**.

| Module | Purpose | Journey step | Requirements |
|---|---|---|---|
| M1 Global map and country selection | Interactive world map; click or search to select a country | 1, 2 | REQ-UX-001, -002, -009; REQ-GEO-001 to -007 |
| M2 Indicator explorer | List and open the indicators available for the selected country | 3 | REQ-UX-003; REQ-IND-001 to -006 |
| M3 Historical and anomaly analysis | Time series and anomalies for the selected indicator | 4 | REQ-UX-004; REQ-HIS-001 to -006; REQ-AGG-001 to -006 |
| M4 Seasonal outlook panel | Display catalogued seasonal forecast information, separated from history | 5 | REQ-UX-005; REQ-FCS-001 to -010 |
| M5 Provenance and methodology | Source records, definitions, aggregation methods, data classes, limitations, attribution | all | REQ-PRV-001 to -006; REQ-GEO-002; REQ-AGG-001 |
| M6 AI explanation panel | Limited, grounded explanations of the current view | 6 | REQ-UX-006; REQ-AI-001 to -012 |
| M7 Data preparation pipeline | Connectors that retrieve source data, compute documented derived values, and publish prepared data for display | supports 3–5 | REQ-IND-006; REQ-PRV-004, -005; REQ-NFR-005, -006; REQ-ERR-001, -002 |
| M8 Repository and documentation | Setup, architecture overview, license, contribution guidance, automated checks | — | REQ-NFR-009 to -014 |

### 3.1 Minimum viable depth per journey step [P]

| Step | Minimum for the MVP | Levers to add depth later |
|---|---|---|
| Map and country selection | All boundary-dataset countries selectable; keyboard-accessible search | Sub-national regions; multiple map styles |
| Indicators | A small initial set (DEC-02) | More indicators; additional products |
| Historical / anomalies | One time series and one anomaly view per indicator | Seasonality views; multi-period comparison |
| Seasonal outlook | One provider product (DEC-03) with probability or anomaly display | Additional providers; skill displays |
| AI | Responsibilities R1–R3 of `07_AI_STRATEGY.md` §1.3 only (DEC-08) | Comparisons; follow-up questions |
| Provenance | A panel per layer/chart plus a methodology page per indicator | Machine-readable provenance export |

## 4. Data dependencies

### 4.1 Status of the evidence

`06_DATA_SOURCES.md` documents seven candidate products. **No product is approved.** The research found material constraints on each, summarized here:

| Product | Finding that most affects the MVP |
|---|---|
| CHIRPS v3 | Precipitation only; no data poleward of 60°; CC BY 4.0 |
| ERA5-Land | Global land coverage; model-based reanalysis; monthly latency documented inconsistently; license texts conflict |
| GDO | Useful drought layers. **Updated by `09`:** file access and formats are now verified for three products (programmatic, no account). Open issues: undocumented routes, files rewritten in place, conflicting licence statements, and a material disagreement between the SPI-3 variants for the same country |
| IRI seasonal | Service being sunset and migrated; image-only access under CC BY-ND (no editing); no data licence |
| C3S seasonal | Documented, programmatic, probabilistic-capable; licence text for non-European contributions unread |
| MODIS NDVI | Terra MODIS ended 2026-12-01; record continuity requires MODIS-to-VIIRS strategy |
| SMAP | Operational; continuity funding unconfirmed; separate Earthdata access; L4 is a model product |

### 4.2 Candidate initial dataset options [R] — for owner decision (DEC-02, DEC-03)

> **Superseded for the first MVP (2026-12-17):** the owner chose the GDO products **SPI-3 CHIRPS and SPI-3 ERA5** (ADR-0002) and put forecasts out of scope. Options A and B below are **not adopted for the first MVP**; they are kept as candidates for later work.

These options are recommendations derived from the evidence. They are **not** decisions. The choice affects licensing (DEC-16), architecture (DEC-15), and requirements (REQ-IND-002, REQ-FCS-001).

**Option A — Single-provider core (recommended for owner consideration)**
- *Historical indicators:* ERA5-Land monthly means for **2 m temperature, total precipitation, and volumetric soil water** (anomalies against a documented baseline).
- *Seasonal outlook:* C3S seasonal forecast monthly statistics or anomalies for **2 m temperature and precipitation**, lead months 1–6.
- *Boundaries:* a boundary dataset chosen under DEC-04 (for example Natural Earth, which is public domain, as one candidate).
- *Why [R]:* one provider, one access mechanism (Climate Data Store API), one licence family; global land coverage, including high latitudes; covers precipitation and soil-moisture anomalies relevant to agriculture (A4); the seasonal product is provider-documented with a hindcast-based anomaly method; the smallest number of integrations for two developers (A6). This reasoning is analysis, not measurement.
- *Trade-offs and unknowns:* ERA5-Land is model-based, so precipitation is not an observation; the monthly latency is documented inconsistently (2–3 months vs about 5 days); CDS request limits could not be confirmed; the C3S additional licence text is unread; the C3S monthly statistics dataset shows "QA Not Passed" flags whose meaning is unknown. There is no vegetation-health indicator and no ready-made drought index.

**Option B — Option A plus CHIRPS v3 precipitation**
- Adds an observation-based precipitation series (satellite–gauge blend, 0.05°, from 1981, open HTTPS, CC BY 4.0).
- *Trade-offs:* a second access path and a second precipitation source (which must not be presented as directly comparable with ERA5-Land, REQ-IND-005); no data above 60° latitude, so country coverage fractions are needed for many countries (REQ-AGG-002).

**Deferred beyond the MVP [R]** — each for the evidence-based reason shown:

| Product | Reason |
|---|---|
| IRI seasonal forecasts | Service sunset and migration to a beta site; no data licence; CC BY-ND image terms prevent re-styling |
| GDO | **Reassess after `09`:** technical access is now demonstrated, so the earlier reason no longer applies. Remaining reasons: licence conflict (DEC-16), undocumented and mutable file routes, and the SPI-3 ERA5 / CHIRPS disagreement. It remains a candidate for DEC-02 |
| NASA SMAP | Separate Earthdata access path; funding continuity unconfirmed; L4 is a model-assimilation product |
| MODIS / VIIRS NDVI | Terra ended 2026-12-01; transition strategy and cross-sensor consistency unstudied |

**Open data-related questions the owner must answer** (details in §10): the first indicators (DEC-02); whether "forecasts" includes short-range weather forecasts — no weather-forecast product was in the candidate list or researched (DEC-03); the boundary dataset (DEC-04); anomaly baseline (DEC-07).

### 4.3 Evidence still needed before approving Option A or B

1. Read the full text of the C3S additional licence and the Copernicus licence terms that govern ERA5-Land, and obtain an owner or legal view on redistributing derived data (DEC-16).
2. Confirm CDS request limits and the actual ERA5-Land monthly latency by testing. This needs a Copernicus account and live requests, which are **not authorized yet** (DEC-23).
3. Confirm variable units and the anomaly reference period from the provider's documentation pages that were not opened.
4. Obtain scientific review of the data-class labels flagged "ambiguous" in `06` §14.
5. Estimate data volumes and storage for the chosen products (not yet done).

## 5. Explicit exclusions

| Excluded from the MVP | Basis |
|---|---|
| A mobile application | `02` §4 |
| User accounts, social features, community reporting | `02` §4 |
| GCI-developed numerical weather or climate forecasting models | A5; `02` §4 |
| Agricultural yield, economic-loss, or farm-level predictions or recommendations | `02` §4; `00` §7 |
| AI-generated forecasts, agronomic advice, or autonomous decisions | `00` §7; `AGENTS.md` §6 |
| Calendar-year forecasts of any kind | Owner instruction, 2026-12-16 |
| Climate projections and scenarios | **[P]** — not in the approved experience; confirm (DEC-19) |
| Short-range weather forecasts | **[P]** — no product researched; confirm scope of "forecasts" (DEC-03) |
| Integration of every available dataset or climate hazard | `02` §4 |
| Guaranteed real-time updates or operational coverage for all regions | `02` §4 |
| Sub-national (province/district) selection | **[P]** — approved experience is country-level |
| Country-to-country comparison and AI comparisons | **[P]** — raises comparability issues (`07` §1.3 R5) |
| Open-ended chat or general climate Q&A outside the current view | **[P]** — `07` §1.3 R6 |
| Data export, public API, user data upload, alerts or notifications | **[P]** — not in the approved experience |
| Languages beyond those chosen by the owner | **[P]** — pending DEC-11 |
| Products deferred in §4.2 (IRI, GDO, SMAP, NDVI) | **[R]** — pending DEC-02/03 |

## 6. Core user journeys

The primary MVP audience is undecided (DEC-01). The journeys below describe behavior only and do not assume a persona. Agriculture is used as an example scenario, not a persona **[Approved: A4]**.

**UJ-1 — Explore a country (the approved primary journey)**
1. The user opens the application and sees the global map (REQ-UX-001).
2. The user selects a country by clicking it or by typing its name (REQ-UX-002, REQ-GEO-003).
3. The country view lists the indicators available for that country (REQ-UX-003).
4. The user opens an indicator, views its historical series and anomaly with the baseline and data class shown (REQ-UX-004, REQ-HIS-001 to -006).
5. The user opens the seasonal outlook and sees issue date, valid period, data class, provider, probabilities as published, and limitations (REQ-UX-005, REQ-FCS-002 to -006).
6. The user requests an AI explanation of what is on screen and receives a cited, labeled answer (REQ-UX-006, REQ-AI-002 to -005).
7. The user opens the provenance panel for any displayed item in two interactions or fewer (REQ-PRV-002).

*Example scenario (agriculture, A4):* a user interested in dry conditions selects a country, opens the precipitation and soil-moisture indicators, compares recent anomalies with the baseline, reads the seasonal outlook's probability shift for the next months, and asks for an explanation. The system must not tell the user what to plant or when (REQ-AI-001).

**UJ-2 — A country the data covers only partly or not at all**
The user selects a country partly outside a product's coverage (for example a high-latitude country for a source limited to 60°N–60°S) or a country smaller than one grid cell. The application shows the covered-area fraction, flags or withholds the value per policy (DEC-06), and offers an explanation of why (REQ-IND-004, REQ-AGG-002, -003, -006, REQ-FCS-008).

**UJ-3 — Understand a forecast without overreading it**
The user views a seasonal outlook and asks "Will next year be dry?". The AI explains the actual valid window and the provider's stated limits, and does not extrapolate (REQ-FCS-003, -004; REQ-AI-006, -008).

**UJ-4 — A source or the AI fails**
A data source is stale or unavailable, or the AI service is down. The rest of the application works, the user is told what is unavailable and why, and stale data is marked (REQ-ERR-001 to -003; REQ-AI-010).

**UJ-5 — Check where a number comes from**
The user opens the provenance record of a chart and finds provider, product and version, units, resolution, period, data class, aggregation method, limitations, and the required attribution (REQ-PRV-001 to -003).

## 7. MVP acceptance criteria

Proposed MVP acceptance criteria, refining `02_OBJECTIVES.md` §3 (which defers confirmation to this document). **[P]** until confirmed.

| ID | Criterion | Verification |
|---|---|---|
| AC-01 | UJ-1 completes for every country in a **reference set of countries** agreed with the owner. The set should include a large country, a small island state, a country partly outside the primary precipitation source's coverage, and Honduras (the project's origin, `01` §1). Set to be agreed. | End-to-end test |
| AC-02 | Every displayed layer or chart has a complete provenance record (REQ-PRV-001). | Automated check |
| AC-03 | Historical and forecast data are visibly distinguished everywhere (REQ-FCS-007, REQ-HIS-005). | UI test and review |
| AC-04 | No forecast or AI output extends beyond its source's valid period, and no calendar-year claim exists (REQ-FCS-003, -004; REQ-AI-008). | Automated copy audit and AI evaluation |
| AC-05 | AI evaluation set results meet the targets in `07_AI_STRATEGY.md` §1.7: 100% numeric faithfulness, 100% citation validity, 100% correct abstention, 0 forecast-overreach violations (proposed targets). | Evaluation report |
| AC-06 | Missing data, uncovered countries, stale data, and AI failure are handled transparently (REQ-ERR, REQ-AGG, REQ-AI-010). | Failure-injection tests |
| AC-07 | Country-level values carry their aggregation method and covered-area fraction (REQ-AGG-001, -002). | UI and unit tests |
| AC-08 | Accessibility and performance targets are met on the agreed profile (REQ-NFR-001 to -004; DEC-20, DEC-21). | Automated scans and manual checklist |
| AC-09 | The license, setup instructions, architecture overview, contribution guidance, and requirement-to-test traceability exist (REQ-NFR-010, -011, -013). | Release checklist |
| AC-10 | Every integrated dataset's license and attribution were verified from the raw official text and recorded (REQ-NFR-012). | Release checklist |
| AC-11 | A person who did not write the setup instructions can run the project from a clean machine (REQ-NFR-011). | Recorded dry run |

## 8. Risks and limitations

| ID | Risk or limitation | Source and effect | Mitigation direction [P] |
|---|---|---|---|
| RSK-01 | Overstatement of forecast skill or period | `AGENTS.md` §6; owner instruction. Highest-severity scientific risk. | REQ-FCS-003/-004, REQ-AI-006/-008; automated copy audit |
| RSK-02 | Licensing or redistribution limits on derived data | `06` §12. Several terms unverified (DEC-16). | Verify raw texts before integrating; legal review |
| RSK-03 | Provider or service discontinuity | `06` §13. IRI sunset, Terra ended, SMAP funding unknown. | Prefer products with documented continuity; isolate connectors (REQ-IND-006) |
| RSK-04 | Coverage gaps and small-country aggregation | `06` §15. Some countries partly or wholly uncovered. | Covered-area fraction; explicit policy (DEC-06) |
| RSK-05 | Mixed baselines and non-comparable products | `06` §15. | Single documented baseline per indicator; visible differences (REQ-IND-005) |
| RSK-06 | Data class ambiguity (reanalysis, blended products, model-assimilation) | `06` §14. | Scientific review before labels are finalized |
| RSK-07 | AI faithfulness and cost | `07` §1.10. | Evaluation first; validator; bounded usage (REQ-AI-011) |
| RSK-08 | Scope exceeds two-developer capacity | A6; capacity unknown (DEC-14). | Minimum viable depth (§3.1); fixed exclusions (§5) |
| RSK-09 | Provider access limits and account requirements | `06` §4, §7. CDS limits unconfirmed; account required. | Pre-compute and cache; test limits once authorized (DEC-23) |
| RSK-10 | Latency of source data | `06` §11. Monthly ERA5-Land latency may be 2–3 months. | Show "data last updated" and valid periods (REQ-HIS-006) |
| RSK-11 | Research evidence limits | `06` §1: summarizing fetch tool; unreadable pages; nothing tested. | Treat [U] items as unverified; re-read raw sources |
| RSK-12 | Accessibility of a map-centered interface | REQ-NFR-001, REQ-GEO-003. | Search-based selection; table alternatives |
| RSK-13 | These documents are drafts | Owner decision 6 of the first approval round. | Do not treat [P] or [R] as requirements |

## 9. Definition of Done

### 9.1 Definition of Done for a change (per `AGENTS.md` §7, §8)
A change is done only when all of the following hold:
1. The change traces to a requirement ID or an approved decision.
2. Tests for the changed behavior exist and **have been run**, and their results are reported, including failures.
3. Static and accessibility checks relevant to the change have been run.
4. Affected documentation is updated, and an ADR is recorded for any significant decision (ADR directory is created only when the first ADR is needed).
5. No unlabeled mock or placeholder data is in a production path.
6. Data-product changes include provenance, licence, and attribution records.
7. The change report states what changed, which files, which tests actually ran, documentation updated, and remaining risks.

### 9.2 Definition of Done for the MVP
The MVP is done when **all** of these hold:
1. Acceptance criteria AC-01 to AC-11 are met and evidenced.
2. All requirements in `03_PRODUCT_REQUIREMENTS.md` with basis A, E, or DOC are met, and every requirement with basis P is either met or explicitly removed by the owner.
3. Every open decision in §10 that affects a shipped feature has been resolved by the owner and recorded.
4. The documentation lists the supported data products with verified licences.
5. A public deployment exists (hosting: DEC-13) with the setup reproducible from the repository.
6. No known requirement violation of REQ-FCS-003, REQ-FCS-004, or REQ-AI-001 to -009 is open.

## 10. Decision register

Every item below was **Open** when written. **§10.1 records which have since been resolved, deferred, or partly resolved by the owner's decisions of 2026-12-17.** The rows themselves are not rewritten. IDs are used across documents `03`, `04`, `06`, `07`, `11`, and `12`.

| ID | Decision needed | Options and trade-offs | Evidence available | Blocks |
|---|---|---|---|---|
| DEC-01 | Primary MVP audience | Researchers/students, developers, agricultural organizations, analysts, public. Choice shapes language, depth, and interface. | None gathered | Wording, AI tone, priorities |
| DEC-02 | Initial indicator set | Options A/B in §4.2. Items in the owner's earlier list not covered by A/B: drought index (would be computed by GCI), vegetation health. | `06` | Datasets, REQ-IND-002 |
| DEC-03 | Forecast/outlook products; whether "forecasts" includes short-range weather forecasts | C3S seasonal (documented, programmatic); IRI (service in transition, image-only); weather forecasts (nothing researched) | `06` §6–7 | M4, REQ-FCS-001 |
| DEC-04 | Boundary dataset and disputed-territory policy | Natural Earth (public domain, de facto policy, variants), geoBoundaries (self-representation; overlaps), World Bank (CC BY 4.0; handling unclear) | `06` §10 | M1, REQ-GEO-001, -005 |
| DEC-05 | Country aggregation method (weighting, land mask, missing cells) | Area-weighted vs simple mean; mask use; per-product choices | `06` §15 (constraints only) | REQ-AGG-001 |
| DEC-06 | Coverage thresholds, low-coverage flagging, small-country policy | Flag vs withhold; threshold value | `06` §15 | REQ-AGG-003, -006, REQ-GEO-007 |
| DEC-07 | Anomaly baseline period(s) | A single common baseline vs each product's own; length of record varies by product | `06` §15 | REQ-HIS-002 |
| DEC-08 | AI interaction form and responsibilities | Explain buttons / buttons plus constrained follow-ups / general chat | `07` §1.3, §1.9 | M6 |
| DEC-09 | AI architecture direction; authorize the evaluation | Options A–C in `07`; evaluation first | `07` §1.5, §1.7 | M6 |
| DEC-10 | LLM provider, hosting, budget, rate limits | Decide after evaluation; criteria in `07` §1.8 | None (not researched) | M6, REQ-AI-011 |
| DEC-11 | Languages | Unknown | None | REQ-NFR-015; evaluation set |
| DEC-12 | Open-source license | Unknown; also affects dependency compatibility | None gathered | REQ-NFR-008, -013 |
| DEC-13 | Technology stack, hosting, deployment | Not researched; limited to what two developers can operate | None | All implementation |
| DEC-14 | Team capacity, target date, measurable MVP completion | Unknown | None | Planning |
| DEC-15 | Data architecture: pre-computed and cached prepared data vs on-demand retrieval | Pre-computation fits provider limits and REQ-NFR-005; on-demand adds latency and quota risk. **Evidence from `09`:** reading small windows of GDO files by HTTP Range is feasible, but source files are rewritten in place, so a pre-computed value must record its source version | `06` §4, §7 limits; `09` §7, §10 | M7 |
| DEC-16 | Provider accounts, redistribution terms, and legal review | Who owns provider accounts; may derived data be republished. For GDO, which of the conflicting licence statements governs; the ODbL terms of the geoBoundaries data (`09` §11) | `06` §12 (several terms unread); `09` §11 | REQ-NFR-012 |
| DEC-17 | Privacy and logging, especially for AI requests | What is logged, retention, third-party transmission | None | REQ-AI-012 |
| DEC-18 | Document numbering: `05_*` is unassigned | Reserve for architecture or another document | — | Document set |
| DEC-19 | Climate projections: confirm exclusion from the MVP | Exclude (proposed) or include with labels | `03` §8 | REQ-FCS-010 |
| DEC-20 | Accessibility target | WCAG 2.2 AA proposed; alternatives possible | None gathered | REQ-NFR-001 |
| DEC-21 | Browser/device matrix and performance reference profile | Unknown; proposed targets in REQ-NFR-004 | None gathered | REQ-NFR-003, -004 |
| DEC-22 | Use of intermediaries such as Google Earth Engine | Official provider endpoints only vs intermediaries; GEE terms not researched; GEE lags providers by weeks | `06` §1, §13 | M7 |
| DEC-23 | Authorization for technical verification (create provider accounts, make test requests, measure latency and limits) | Required to close verification gaps in `06` §17. **Partly exercised:** a limited, account-free GDO test was run (`09`). Tests needing a provider account (for example the Copernicus Climate Data Store for ERA5-Land and C3S) remain unauthorized and have not been run | `06` §17; `09` | Option A/B approval |
| DEC-24 | Honduras vertical: "compare" without blending; AI and forecasts out of this vertical | Comparison statistics (`11` §6.6) vs side-by-side display only; confirm AI/forecast deferral | `11` §1, §2, §6.6 | Vertical scope |
| DEC-25 | Interface language(s) for the Honduras vertical (extends DEC-11) | Spanish, English, or both | None | `text` module; wording review |
| DEC-26 | Pipeline language, Python version, install and pinning method | Python reusing validated code vs keep 3.9.6 vs JavaScript throughout | `11` §3.4, §4; `09` | Pipeline |
| DEC-27 | Web approach for the vertical | No framework and no basemap vs framework and map library with external tiles | `11` §5, §6 | Interface |
| DEC-28 | Data package format and where generated data lives | Plain JSON plus typed arrays vs Parquet/Zarr; commit vs build artifact | `11` §5.2, §5.3 | Package |
| DEC-29 | Authorize the history backfill (about 7–8 GB, serial, throttled) | Full; staged (2026 first); none | `11` §3.3 (measured chunk sizes) | M2 |
| DEC-30 | Boundary dataset for the vertical (instance of DEC-04) | Natural Earth vs geoBoundaries | `09` §8; `11` §6.3 | Map, statistics |
| DEC-31 | Comparison statistics and wording; scientific review | Correlation, mean absolute difference, same-class share, none | `11` §6.6 | Compare view |
| DEC-32 | Test and CI tooling for the vertical | Standard library vs third-party runners; browser-automation dev dependency | `11` §10 | Tests |
| DEC-33 | Hosting and public release timing for the vertical | Local only vs static hosting later | None | M4 |
| DEC-34 | Acceptance of the residual licence risk for the SPI products | Accept with attribution and "modified" notice vs hold public release | `11` §9; `09` §11 | Public release |
| DEC-35 | Update cadence and revision policy | Manual per dekad vs scheduled | `11` §5.4 | Operations |
| DEC-36 | Initial map extent: Honduras only, or Honduras with other countries as non-selectable context geometry (ADR-0005) | Affects how "select Honduras" is realized and the size of the boundary data | `12` §4 | Map module |
| DEC-37 | File format of the verbatim extracts (ADR-0006) | NetCDF-4 (keeps source attributes), NumPy archive, or another | `11` §5.2; audit §2.2 | Engine |
| DEC-38 | Frontend build tooling and internationalization library (ADR-0004, ADR-0010) | Bundler and dev server, linting, test runners, i18n library; each is a dependency whose licence must be verified | `12` §9 | Web |
| DEC-39 | Definition of weighted percentiles, and whether percentiles are published | The validation script uses an unpublished convention (audit T7) | `10` §5, T7 | Statistics |
| DEC-40 | Soil-moisture-derived content in repository documents at the time of public release (ADR-0008) | Keep, restrict, or remove statistics and the quoted licence text | `10` §12 (Q4) | Public release |
| DEC-41 | Commit small real-data fixtures to Git (SPI products only) | Depends on DEC-34 | `10` §8.1, Q11 | Tests |
| DEC-42 | Who reviews the Spanish scientific wording (ADR-0010) | Owner, a domain reviewer, or other | None | Interface text |

### 10.1 Resolution log (added 2026-12-17)

"Resolved" means the owner decided it. "Partly" means part of the decision remains open, stated in the last column. IDs not listed remain **Open**.

| ID | Status | Resolution | Source / what remains open |
|---|---|---|---|
| DEC-02 | **Resolved (first MVP)** | Initial indicators: SPI-3 CHIRPS and SPI-3 ERA5 | ADR-0002 |
| DEC-03 | **Deferred** | Forecasts and seasonal outlooks are out of the first MVP | ADR-0002 |
| DEC-04 | **Resolved (Honduras)** | Natural Earth 10 m, not an official national boundary | ADR-0007 |
| DEC-08, DEC-09, DEC-10 | **Deferred** | AI is out of the first MVP | ADR-0002 |
| DEC-11 | **Resolved (first MVP)** | Spanish initially, prepared for internationalization | ADR-0010 |
| DEC-13 | Partly | Stack: Python batch engine, React/TypeScript/MapLibre static app, no API or database. **Hosting and deployment remain open** | ADR-0003, ADR-0004 |
| DEC-15 | **Resolved** | Offline pre-computation; no on-demand retrieval and no API | ADR-0003 |
| DEC-17 | Partly | No third-party requests from the interface (no external basemap). **Analytics and any logging policy remain open** | ADR-0005 |
| DEC-18 | Partly | `10` is the audit, `11` the superseded plan, `12` the 2026 slice plan. **`05` and `08` remain unassigned** | This change |
| DEC-19 | Not formally decided | Climate projections are excluded in practice (no additional indicators, no forecasts) | ADR-0002 |
| DEC-22 | Not applicable | The first MVP uses the provider's public file tree directly | `12` §3 |
| DEC-23 | Partly | The account-free GDO test was run. Tests needing a provider account are not required for the first MVP | `09` |
| DEC-24 | **Resolved** | Side-by-side comparison, no combination or combined series; AI and forecasts out of the first MVP. **Comparison statistics remain open (DEC-31)** | ADR-0002 |
| DEC-25 | **Resolved** | Spanish interface with i18n | ADR-0010 |
| DEC-26 | Partly | Python 3.12 is the initial version, **conditional on validating the geospatial dependencies (not yet done)**. **Install method and lock mechanism remain open** | ADR-0009 |
| DEC-27 | **Resolved** | React, TypeScript, MapLibre GL JS; no external basemap | ADR-0004, ADR-0005 |
| DEC-28 | Partly | Processed files plus a versioned manifest. **Package format details and storage location remain open** | ADR-0003 |
| DEC-29 | Staged | Historical backfill 1991–2025 **not started and not authorized**. The 2026 slice comes first; **confirmation to start the 2026 download is requested** | ADR-0006; `12` §12 |
| DEC-30 | **Resolved (Honduras)** | Natural Earth | ADR-0007 |
| DEC-36 to DEC-42 | Open | Raised on 2026-12-17 | Rows above |

No decision other than those listed above has been made. DEC-01, DEC-05, DEC-06, DEC-07, DEC-12, DEC-14, DEC-16, DEC-20, DEC-21, DEC-31, DEC-32, DEC-33, DEC-34, and DEC-35 remain **Open**. For DEC-05, the audit recommends the exact area-weighted method (M3) but the owner has not approved it.

### 10.2 Second resolution update (2026-12-17, after the product reorientation)

| ID | Status | Resolution | Source / what remains open |
|---|---|---|---|
| DEC-03 | **Reactivated** | Outlooks are in the first MVP **when a validated source exists**; the source is not yet selected | ADR-0011, ADR-0017 |
| DEC-05 | Provisional | The exact area-weighted method (M3) is used; **owner confirmation pending** | ADR-0015 |
| DEC-08, DEC-09 | **Resolved** | Assistant with evidence tools and explicit Datos / Interpretación / Recomendación separation; manual tool loop in the browser | ADR-0016 |
| DEC-10 | Open | A reference adapter (Anthropic Messages API, local dev proxy) exists; the **production provider, budget, and deployment endpoint remain open** | ADR-0016 |
| DEC-17 | Open | Includes whether sending questions to an AI provider at runtime is acceptable | ADR-0016 |
| DEC-18 | **Resolved** | `05` = non-goals, `08` = system architecture | `05`, `08` |
| DEC-26 | **Resolved** | uv-managed CPython 3.12, pinned and locked; validation passed | ADR-0013 |
| DEC-28, DEC-37 | **Resolved** | JSON package with checksums; NetCDF-4/HDF5 partial extractions | ADR-0015 |
| DEC-32, DEC-38 | **Resolved (initial set)** | Vite, Vitest, pytest; no chart, UI-kit, or i18n library; no browser automation for now | ADR-0014 |
| DEC-39 | Provisional | No percentiles are published | ADR-0015 |
| DEC-06 | Provisional | Coarse-resolution warning below 3 full-cell equivalents; owner confirmation pending | ADR-0012 |
| DEC-01 | Open | The owner frames the need from the producer's perspective; a formal primary audience is not recorded | `01` revision |

### 10.3 Third resolution update (2026-12-19, history)

| ID | Status | Resolution | Source / what remains open |
|---|---|---|---|
| DEC-29 | **Authorized (stage 2)** | Owner, 2026-12-19: a 2025 pilot (≈295 MB estimated; 201.5 MB transferred), then 1991–2024 in stages of at most 2 GB, serial and throttled, after the pilot is checked | ADR-0015 amendment 2.0.0; `docs/research/2026-12-17-historial-1991-2025-diseno.md` |
| DEC-31 (between years) | **Resolved for years** | Years are compared side by side only, same product and same dekad: no ranks, records, differences, period means or percentiles between years. Comparison statistics between products remain open | ADR-0015 amendment 2.0.0 |
| History schema | **Resolved** | Schema 2.0.0, multi-year package; engine and web migrate together | ADR-0015 amendment 2.0.0 |
| History defaults | Applied, not explicitly confirmed | The design's recommended answers are used for its other questions: 1 s between requests and 10 s between files; provider revisions are only reported (DEC-35 stays open); matrix colour = share of area with SPI-3 ≤ −1; baseline-period and software-version limitations are shown; an integrity failure stops the app; the assistant answers about the visible year only; ERA5 is still read by ranges | design note §9 |
