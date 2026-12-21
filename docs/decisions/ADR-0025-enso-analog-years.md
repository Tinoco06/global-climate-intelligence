# ADR-0025: ENSO analog years: what followed in past years with a similar El Niño (history, not a forecast)

**Status:** Accepted. The owner approved this ADR as written on 2026-12-19 ("si"), after asking for it ("Sí, prepáralo"). That includes the items marked **[choice]**: the July–June window and the placement in Perspectivas. The items under "Open" are not decided.
**Date:** 2026-12-19
**Related:**
- ADR-0002: products never blended.
- ADR-0006: provider files are stored verbatim with a checksum.
- ADR-0015: package format; schema 2.3.0 would be added here.
- ADR-0016: the assistant.
- ADR-0017: seasonal outlooks, which stay separate.
- ADR-0024: the compendium band, reused here.
- Research: `docs/research/2026-12-19-analogos-enso.md`.
- `docs/05_NON_GOALS.md` §1–§2.

## Context
The owner wants GCI to say more about what 2027 may bring for Honduras's producers, without GCI producing a forecast of its own (`05` §1–§2).

**What GCI already shows**
- The seasonal outlooks of IRI and NMME, up to June–August 2027 (ADR-0017).
- 36 years of SPI-3 history with the 1991–2025 band (ADR-0024).

**The current El Niño**
- NOAA CPC keeps an El Niño Advisory (discussion of 2026-12-10). A strong to very strong event is likely through January–March 2027.
- The observed RONI for September–November 2026 is 2.15.

**The national precedent**
- In its outlook of 2026-09-09, CENAOS (COPECO) used analog years: 1982, 1997, 2015 and 2023.
- It does not publish how it chose them.

**The evidence (research note §5)**
- ENSO is the main interannual driver of rainfall in the Dry Corridor, but it explains only a moderate share of it (R² 0.09–0.27 by window, Kowal et al. 2022).
- Its signal is strongest from July to October. It is weakest in January–June, the months that follow the current peak.
- A check on GCI's own history found that the years after strong El Niños range from very dry to very wet. 2010, for example, turned to La Niña and was very wet.
- An average of those years would therefore look "normal" and hide the spread.

## Decision

### 1. Index: RONI from NOAA CPC
- RONI is the official ENSO index since 2026-02-01 (NWS notice PNS 26-05).
- File: `https://www.cpc.ncep.noaa.gov/data/indices/RONI.ascii.txt`, plain text with columns `SEAS YR ANOM`.
- The ONI is not used. Its base periods move every 5 years, and its table changed from ERSSTv5 to ERSSTv6 in 2026.
- The interface names the difference with CENAOS, which uses the ONI (see §5).

### 2. Download and storage (ADR-0006)
- A new command, `gci-engine enso-fetch`, run only by hand like `outlook-fetch`, stores the file verbatim in `data/original/enso/`. That folder is ignored by Git.
- It records alongside the file: SHA-256, URL, `Last-Modified`, the retrieval time and the last season in the table.
- The build reads only the stored file and never downloads.
- CPC revises recent values for up to two months, so a refresh is a new file with a new SHA-256, never an overwrite.
- The interface makes no request to CPC.

### 3. Selection rule, fixed before looking at rainfall
- An El Niño episode follows CPC's rule: at least 5 consecutive overlapping seasons with RONI ≥ +0.5.
- An episode is an **analog** when:
  - it ended before the current episode began;
  - its peak RONI is ≥ 1.5, compared at two decimals as the file publishes them;
  - its months are inside GCI's history (from January 1991).
- Every episode that meets the rule is shown. None is picked as "the most similar".
- Membership is recomputed by the engine from the stored file. A change in membership after a refresh appears as a different list with a different file date.
- With the file of 2026-12-03 (SHA-256 `76abd371…769de61c`, tested 2026-12-19), four episodes qualify:

  | Episode | Peak RONI |
  |---|---|
  | 1991–92 | 2.12 (DJF) |
  | 1997–98 | 2.28 (NDJ) |
  | 2009–10 | 1.50 (NDJ), exactly at the threshold |
  | 2015–16 | 2.25 (NDJ) |

- 2023–24 peaks at 1.42 and does not qualify.
- 1982–83 is before GCI's history.

### 4. What is shown
**Window [choice]:** July of the episode's first year to June of the next year.
- This covers the months already observed in 2026 and the six months after the peak, the same reach as the stored outlooks.
- July–October 2027, where the signal is stronger, is not shown. It is 7–10 months away, and by then the strong events of the record had already changed phase.

**The chart**
- One line per analog episode, for the selected region and product.
- The 2026 line runs up to its last dekad.
- The ADR-0024 band of 1991–2025 sits behind the lines.
- The number of episodes is always visible ("4 episodios con un pico de al menos 1.5").

**Never shown**
- A mean, median, count or any other aggregate of the analogs.
- A ranking.
- Future tense.
- A blend of CHIRPS and ERA5.

**Always shown**
- The data class: observed SPI-3 (CHIRPS) or reanalysis (ERA5), plus an observed sea-surface index (CPC analysis).
- The label "Historia, no pronóstico".
- The current RONI with its season and file date.
- The rule, as listed in §3: index, threshold and episode definition.
- The limitations:
  - ENSO explains a moderate share of the rainfall;
  - January–June is where its signal is weakest;
  - 1991–2020 is the SPI baseline and includes the analogs;
  - recent RONI values are revisable.

**Placement [choice]:** a separate section in Perspectivas, below IRI and NMME, so that it is read next to the outlooks but not mistaken for one. It names CENAOS as the national authority, with a plain link to its outlook page. The link makes no request until clicked.

### 5. CENAOS
The interface says the following in plain words:
- the national service also uses analog years: 1982, 1997, 2015 and 2023;
- CENAOS uses the ONI;
- with the RONI, 2023–24 stays below 1.5;
- 1982 is outside GCI's history.

GCI does not claim to reproduce CENAOS's choice.

### 6. Licence
- CPC's own "Disclaimer" link points to the general NWS notice (`https://www.weather.gov/disclaimer/`; link tested 2026-12-19).
- That notice makes NWS data public domain unless a page states otherwise.
- It forbids claiming NOAA's endorsement and presenting modified content as official.
- The package would carry the RONI seasons from 1990 onwards and the derived episodes.
- Citation: NOAA Climate Prediction Center, RONI, the file's date and its SHA-256.

### 7. Package (schema 2.3.0, additive)
- A new file, `enso/roni.json`, holds:
  - `source`: URL, SHA-256, `Last-Modified`, retrieval time and last season;
  - the seasons from DJF 1990;
  - the episodes;
  - the analog rule and its members;
  - the current episode, marked open.
- The catalog gets an `enso` section.
- `verify` recomputes the episodes from the stored seasons.
- The analog lines use the per-year stats files already in the package: no new rainfall numbers are computed.

### 8. Assistant
- The assistant (ADR-0016) gets no tool for analogs.
- It must not use them to answer "qué pasará".

## Consequences
- Producers see what happened after the four strong El Niños in GCI's record, next to the outlooks, with the spread visible.
- They also see that the past does not settle what 2027 will do.
- The list of analogs depends on the index and the threshold: 2009–10 is exactly at 1.5, and 2023–24 just below it. The interface states the rule, so that the reader sees the dependence.
- This is an indicator beyond the two SPI-3 products. On acceptance:
  - `05_NON_GOALS.md` §1 gains an exception for the RONI as context only;
  - `04_MVP_SCOPE.md` and `06_DATA_SOURCES.md` gain the new source;
  - ADR-0015 is amended for schema 2.3.0.
- Effort: one to two sessions (engine: fetch, episodes, package, tests; web: Perspectivas section, chart, texts, tests).

## Open
- Whether to also show July–October 2027 (Postrera) with a stronger warning. The proposal does not.
- Whether to ask CENAOS how it chooses its analog years, to align with it or explain the difference.
- Whether the threshold 2.0 should be offered as an alternative view. That would leave n = 3 with the RONI: 1991–92, 1997–98 and 2015–16. The proposal keeps only 1.5.
