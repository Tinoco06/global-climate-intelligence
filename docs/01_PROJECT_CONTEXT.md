# 01 — Project Context

**Status:** Draft for owner review  
**Project:** Global Climate Intelligence (GCI)  
**Last updated:** 2026-12-16; revision of 2026-12-17 added below

> **Revision of 2026-12-17 — the problem GCI addresses first (as stated by the owner).** In Honduras, especially in the **Dry Corridor and the south (Choluteca and Valle)**, low-rainfall conditions can cause crop losses, pasture deterioration, water scarcity, and economic harm to producers. A producer needs more than rainfall totals. They need to understand what is happening to the climate conditions of their zone; whether an anomaly or a drought is developing; how the current situation compares with the historical record; what conditions might come in the next weeks or months; which risks could affect crops, livestock, and water availability; and which preventive or adaptation measures to consider.
>
> **What the data support today** (`09`, ADR-0012): two drought indicators (SPI-3 from CHIRPS v3 and from ERA5, Copernicus GDO) at 0.05° and 0.25°, summarized for the country and its 18 departments; **not** at municipal level. Outlooks are integrated only from a verified source (ADR-0017). Impacts and recommendations come only from cited sources (`07` §0.3). The original text below is kept.

## 1. Background

GCI emerged from the need to make climate and drought information more accessible and useful, initially motivated by the effects of drought and climate variability on agriculture in Honduras.

The concept has since expanded: rather than building a Honduras-only tool, GCI is intended to provide a global view, with the ability to explore information at regional and country levels where the underlying data supports that granularity.

## 2. Problem space

Climate information is distributed across scientific organizations, datasets, portals, APIs, and model products. These sources may differ in:
- Geographic coverage and spatial resolution.
- Temporal coverage and update frequency.
- Units, variable definitions, and baselines.
- Historical, near-real-time, forecast, and projection periods.
- Access methods, formats, terms, and licensing.
- Uncertainty communication and intended use.

Combining these sources responsibly requires more than placing layers on a map. GCI must preserve metadata, explain differences, and avoid implying that unlike datasets are directly comparable.

## 3. Intended audiences

Potential audiences include:
- Researchers and students.
- Developers and open-source contributors.
- Agricultural organizations and producers.
- Climate and environmental analysts.
- Journalists, educators, and the interested public.
- Organizations exploring climate-related risks.

The primary MVP audience remains **to be decided**.

## 4. Scientific and data context

GCI may integrate data and products from established scientific and public institutions. Candidate sources to investigate include:
- Copernicus Climate Change Service (C3S).
- Copernicus Global Drought Observatory (GDO).
- International Research Institute for Climate and Society (IRI).
- CHIRPS precipitation datasets.
- ERA5 and ERA5-Land reanalysis products.
- NASA and other relevant Earth-observation services.

This list is a research starting point, not an approved integration list. Availability, access method, license, attribution, update schedule, spatial and temporal resolution, latency, and suitability must be verified for each specific product before implementation.

## 5. Key terminology

Agents and contributors must use these terms carefully:

- **Observation:** measurement or remotely sensed observation of a real-world condition.
- **Reanalysis:** a retrospective estimate combining observations and a consistent model/data-assimilation system.
- **Historical indicator:** a metric calculated from observations, reanalysis, or another documented historical dataset.
- **Weather forecast:** a prediction of atmospheric conditions over a relatively short lead time.
- **Seasonal forecast:** probabilistic outlook for conditions over a future season or multi-month period.
- **Climate projection:** model-based exploration of possible future climate under stated assumptions or scenarios, often over longer time horizons.
- **Scenario:** a conditional representation of a possible future, not a guaranteed prediction.
- **AI explanation:** generated interpretation of supplied data and sources; not itself a scientific forecast.

Do not use these terms interchangeably.

## 6. Geographic granularity

The product ambition is global exploration with country and regional views. Actual granularity must be determined by each source's resolution and methodology.

A country boundary does not make a dataset country-accurate. Aggregating grid data to administrative boundaries must document the method and limitations. Do not imply local precision when the source only supports coarse regional analysis.

## 7. AI context

AI is intended to improve accessibility and interpretation. Potential roles include:
- Answering questions about visible indicators and selected regions.
- Summarizing source metadata and documented trends.
- Comparing periods or regions where the data is methodologically comparable.
- Explaining forecast probabilities and uncertainty.
- Guiding users to relevant layers and sources.

AI must cite or identify the underlying data products used in its answer. It must say when data is unavailable or insufficient. It must not fabricate values, causal explanations, or forecast confidence.

## 8. Open-source context

The project should be built for external inspection and contribution:
- Clear setup and architecture documentation.
- Reproducible data workflows where possible.
- Explicit license and attribution handling.
- Issue and contribution guidelines.
- Tests and quality checks.
- Understandable module boundaries.

## 9. Known constraints

- The team wants to deliver a small, demonstrable MVP rather than a large platform.
- The project should be useful and visually compelling, but not at the expense of scientific accuracy.
- Prefer established datasets and models over building new climate models from scratch.
- Cost, rate limits, data volume, and operational complexity must be considered.
- Team size, available hours, budget, deployment preferences, and target release date are not yet confirmed.

## 10. Open research questions

For every candidate dataset or API, document:
1. Provider and exact product name.
2. Variables and units.
3. Geographic and temporal coverage.
4. Spatial and temporal resolution.
5. Historical depth and forecast lead time, if applicable.
6. Update frequency and latency.
7. Access method, authentication, limits, and expected volume.
8. License, terms of use, and attribution.
9. Known caveats and uncertainty.
10. Whether it is suitable for the intended MVP use case.
