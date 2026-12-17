# 00 — Project Vision

**Status:** Draft for owner review  
**Project:** Global Climate Intelligence (GCI)  
**Last updated:** 2026-12-16; revision of 2026-12-17 added below

> **Revision of 2026-12-17 (owner's product reorientation, ADR-0011).** GCI is a **climate-intelligence platform for identifying, monitoring, and anticipating climate risks — especially drought and adverse climate conditions — that affect food- and livestock-producing zones.** It combines (1) scientific data, (2) historical and geospatial analysis, (3) forecasts and climate outlooks **when valid sources exist**, (4) assessment of productive risks, and (5) AI that interprets evidence and gives contextualized recommendations. GCI is **not** a conventional weather application. The first territory is **Honduras** (ADR-0001), with a demonstration case in the south (**Choluteca and Valle**). The global vision stays; other countries come after this first vertical. **GCI** remains the main identity; no definitive product name for the vertical has been chosen. The original text below is kept.

## 1. Vision

Build a trusted, open-source global climate intelligence platform that makes climate information easier to explore, interpret, and apply through geospatial visualization, integration of scientific data sources, and carefully grounded AI-assisted analysis.

GCI should help people move from fragmented climate datasets and technical products toward a clearer understanding of climate conditions, patterns, risks, and uncertainty at global, regional, and country levels.

## 2. Why this project should exist

Climate information is produced by many scientific institutions and data services. It can be difficult for non-specialists, developers, researchers, and decision-makers to discover, compare, interpret, and use that information.

GCI aims to create an accessible open-source layer that brings relevant sources together, makes their provenance visible, and provides useful ways to explore them.

## 3. Primary identity

GCI is a **global climate intelligence platform**. Agriculture is an important use case, not the platform's only identity or exclusive audience.

Potential areas of application include:
- Agricultural and food-system risk awareness.
- Drought and water-stress monitoring.
- Precipitation and temperature analysis.
- Climate extremes and environmental risk exploration.
- Research, education, and public understanding.

These are areas of interest, not all approved MVP requirements.

## 4. Product principles

1. **Scientific integrity:** source data and methodology must be traceable.
2. **Transparency:** communicate limitations, uncertainty, units, and resolution.
3. **Open source:** make the project inspectable, reusable, and welcoming to contributors.
4. **Accessibility:** make complex information understandable without hiding scientific nuance.
5. **Geospatial first:** use maps and spatial exploration where they add genuine value.
6. **Useful AI:** use AI to explain, compare, summarize, and help navigate verified information.
7. **Modularity:** add data sources and capabilities without tightly coupling the platform to one provider.
8. **Performance:** treat data volume, map rendering, and processing cost as design constraints.
9. **Reproducibility:** document data processing and analytical methods.

## 5. What success looks like

Early success means delivering a credible, polished, publicly accessible MVP that:
- Demonstrates at least one useful end-to-end climate data workflow.
- Shows provenance and metadata for displayed information.
- Supports meaningful geographic exploration.
- Explains the difference between historical conditions and forecasts.
- Includes a useful, evidence-grounded AI interaction if feasible within MVP scope.
- Has clear documentation, reproducible setup, tests, and contribution guidance.
- Gives external developers and technically sophisticated users a reason to inspect, use, and contribute to the repository.

Recognition is an ambition, not a guaranteed outcome or a substitute for usefulness and engineering quality.

## 6. Positioning

**Working description:** An open-source platform for exploring global climate data, understanding climate risks, and turning scientific information into accessible insights.

## 7. Boundaries

GCI is not initially intended to:
- Replace national meteorological agencies or scientific forecasting centers.
- Claim to produce authoritative weather forecasts.
- Guarantee country-level predictions for a particular future year.
- Make autonomous agricultural, financial, or emergency decisions.
- Hide uncertainty behind confident AI-generated language.

## 8. Open questions

These questions must be resolved before they become requirements:
- Which initial user group should the MVP serve most strongly?
- Which climate risk or indicator should be the first complete end-to-end use case?
- Should the first release cover the entire world at coarse resolution, or prioritize the Americas at greater detail?
- Which languages are required for the first release?
- What open-source license should the repository use?
- What is the target date and realistic team capacity for the first public release?
