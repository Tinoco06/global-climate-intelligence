# 05 — Non-Goals

**Status:** Draft for owner review  
**Project:** Global Climate Intelligence (GCI)  
**Last updated:** 2026-12-17

This document consolidates what GCI deliberately does **not** do in the first MVP. It gathers non-goals that were spread across `00` §7, `02` §4, `04` §5, and the ADRs. A non-goal changes only by an owner decision recorded in an ADR.

## 1. Product non-goals

| Non-goal | Basis |
|---|---|
| A conventional weather application (current weather, hourly forecasts as the main experience) | ADR-0011 |
| Replacing national meteorological services or official forecasting centres (in Honduras, the national outlooks and warnings remain the authority) | `00` §7 |
| Producing authoritative forecasts or a GCI-developed meteorological or climate model | `00` §7; ADR-0011 |
| Guaranteeing that a recommendation avoids losses, or making autonomous agricultural, financial, or emergency decisions | `00` §7; ADR-0011 |
| Predicting exact crop yields, economic losses, or farm-level outcomes | `02` §4 |
| Countries other than Honduras in the first MVP | ADR-0001 |
| Municipal statistics where the data resolution does not support them | ADR-0012 |
| User accounts, authentication, social features, community reporting | `02` §4; owner instruction 2026-12-17 |
| A mobile application in addition to the responsive web application | `02` §4 |
| NDVI, soil moisture, and other indicators beyond the two SPI-3 products, until approved. Exception: the RONI ENSO index of NOAA CPC, as context for the analog years only, never mapped (ADR-0025) | ADR-0002, ADR-0008, ADR-0011, ADR-0025 |

## 2. Scientific non-goals

| Non-goal | Basis |
|---|---|
| Combining SPI-3 CHIRPS and SPI-3 ERA5 into a blended, averaged, or ensemble series | ADR-0002 |
| Presenting historical results as predictions, or a seasonal outlook as a forecast for a calendar year. The analog years of ADR-0025 are history: each year as its own line, labelled "Historia, no pronóstico", with no average | `AGENTS.md` §6; ADR-0011; ADR-0025 |
| Computing GCI's own SPI or anomaly baselines in the first MVP (the provider's values and declared baseline are shown) | `03` §2.1 |
| Fictitious data, placeholders, or mock data presented as real | `AGENTS.md` §7 |
| Drawing an unofficial "Dry Corridor" polygon | ADR-0012 |

## 3. Technical non-goals

| Non-goal | Basis |
|---|---|
| A permanent backend API, PostgreSQL, PostGIS, Supabase, or any database | ADR-0003 |
| Requests to data providers from the interface during normal use | ADR-0005 |
| External basemap tiles | ADR-0005 |
| Downloading the complete global NetCDF archives (about 24 GB) | ADR-0006 |
| The 1991–2025 historical backfill before the owner authorizes it | ADR-0006 |
| Storing API keys or generated data in the repository | ADR-0015, ADR-0016 |
| Publishing the soil-moisture anomaly product in any public artifact | ADR-0008 |
