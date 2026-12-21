import type { GlossaryEntry, GlossaryId, SpiClassId } from './glossary';

/**
 * English glossary: a BETA translation of the Spanish glossary (glossary.ts), which stays the reference text.
 * Its scientific wording has not been reviewed yet (ADR-0010, ADR-0018); keep it in step with the Spanish entries.
 */
export const glossaryEn: Readonly<Record<GlossaryId, GlossaryEntry>> = {
  spi3: {
    plain: 'Drought indicator for the last 3 months',
    term: 'SPI-3 (Standardized Precipitation Index, 3-month accumulation)',
    means:
      'Compares the rain accumulated over the last 3 months with the usual rain for the same time of year in 1991–2020. 0 is usual; negative values mean less rain than usual and positive values, more.',
    tells:
      'A value of −1 or less means rain clearly below usual. By construction of the index, under normal conditions this happens about 1 time in 6; −2 or less, about 1 time in 40.',
    limits:
      'It measures rain only. It does not measure soil moisture, crop or pasture condition, water availability or losses. It is a historical indicator (what already happened), not a forecast.',
    source: 'Copernicus Global Drought Observatory (JRC). WMO scale, SPI user guide (WMO-No. 1090).',
  },
  chirps: {
    plain: 'Rainfall estimate from satellites and stations',
    term: 'CHIRPS v3 (Climate Hazards Group InfraRed Precipitation with Station data), 0.05° grid',
    means: 'Combines satellite observations with weather-station records to estimate rainfall.',
    tells: 'Gives the finest spatial detail in GCI (cells of about 5 km).',
    limits:
      'It is an estimate, not a direct measurement at each place. Its grid is finer than the real information it holds. It incorporates ERA5 information, so agreeing with ERA5 is not an independent confirmation.',
  },
  era5: {
    plain: 'Historical reconstruction of climate conditions',
    term: 'ERA5 (ECMWF / Copernicus reanalysis), 0.25° grid',
    means: 'A weather model that reconstructs past climate by combining millions of observations.',
    tells: 'Gives a second view, methodologically independent, of the rain of recent months.',
    limits:
      'Cells of about 28 km: small departments such as Valle have very few cells and the result has little detail. It does not separate sea from land on the coast.',
  },
  regionMean: {
    plain: 'Regional average',
    term: 'Area-weighted mean of the cell SPI-3 values (method M3, provisional)',
    means: 'The average of the indicator over the whole region, giving more weight to cells that cover more area.',
    tells: 'Sums up the general situation of the region in one number.',
    limits:
      'It hides differences within the region. It is not an SPI computed for the region as a whole. The method is pending confirmation.',
  },
  yearsBand: {
    plain: 'Band of the earlier years',
    term: 'Minimum, maximum and middle half (25 % and 75 % quantiles, linear method) of each full year’s regional average, by 10-day period',
    means:
      'For each 10-day period, the region’s averages of all the full reference years are taken. The light area runs from the lowest to the highest value. The dark area is the middle half of the years: those left after removing the highest quarter and the lowest quarter.',
    tells: 'Shows between which values the region’s average moved, year after year, at that time of year.',
    limits:
      'It is a range and a count, not a forecast. Each source (CHIRPS or ERA5) has its own band and they are never mixed. Because the provider computes the indicator with 1991–2020 as its reference period, the averages tend to 0 in those years by construction.',
  },
  ensoAnalogs: {
    plain: 'Years with a similar El Niño',
    term: 'RONI (Relative Oceanic Niño Index), from NOAA CPC',
    means:
      'The RONI measures how much warmer or cooler than usual the sea surface of the tropical Pacific is, season by season. An El Niño episode is a run of {rachas} or more consecutive seasons with a RONI of {minimo} or higher. All the episodes of GCI’s record whose peak was {pico} or higher are shown here.',
    tells:
      'Shows, side by side, what happened to the region’s rainfall from July to June in each of those episodes, next to the current episode and the range of the reference years.',
    limits:
      'It is history, not a forecast: it does not anticipate the rain of any year to come. The episodes are few and differ from one another, and El Niño explains only part of the rainfall. No figure that sums up the episodes is calculated, and they are not ranked.',
    source: 'NOAA, Climate Prediction Center (CPC): RONI index.',
  },
  yearsAtOrBelow: {
    plain: 'How many years had an equal or lower average',
    term: 'Count of full reference years whose regional average is ≤ the current year’s, in the same 10-day period',
    means:
      'Among the full reference years, it counts how many had, on that same date, an average equal to or lower than the current year’s. Years are listed by year, not by value.',
    tells: 'Places the current year’s value among the earlier years with a count only: “none”, “1”, “12 of 35”.',
    limits:
      'It does not order the years or single any of them out. It is not a forecast. It uses one source at a time and only the years with data on that date. It does not indicate damage or losses.',
  },
  shareDry: {
    plain: 'Territory with rain clearly below usual',
    term: 'Fraction of the valid area with SPI-3 ≤ −1',
    means: 'Which part of the territory had an at least moderate rain deficit.',
    tells: 'Shows how widespread the rain deficit is, not only how intense.',
    limits: 'The −1 threshold comes from the provider legend. It does not indicate damage or losses.',
  },
  shareExtreme: {
    plain: 'Territory with an extreme rain deficit',
    term: 'Fraction of the valid area with SPI-3 ≤ −2',
    means: 'Which part of the territory had an extreme, rare rain deficit.',
    tells: 'Points to where the rain deficit is most unusual.',
    limits: 'Very low rain compared with usual does not by itself measure the impact on crops, livestock or water.',
  },
  validArea: {
    plain: 'Territory with data',
    term: 'Valid area fraction',
    means: 'Which part of the region has data for the chosen date.',
    tells: 'Below 100 %, the result describes only the part with data.',
    limits: 'Cells without data are never counted as zero.',
  },
  cells: {
    plain: 'Data cells covering the region',
    term: 'Full-cell equivalents',
    means: 'How many cells of the product grid cover the region.',
    tells: 'With fewer than 3, the result has little detail for that region.',
    limits: 'A coarse grid cannot describe local differences (ADR-0012). There is no municipal data.',
  },
  partial: {
    plain: 'Data available until {fecha}',
    term: 'Data coverage of the year',
    means: 'A complete year has 36 ten-day periods. In the current year, data run up to the last date published by each source.',
    tells: 'Comparisons with the past come from the indicator itself, which already compares with 1991–2020.',
    limits: 'Values may be revised by the provider. Each year is shown on its own: the interface computes no statistics between years.',
  },
  historical: {
    plain: 'What already happened, not a forecast',
    term: 'Historical indicator (estimated observation and reanalysis)',
    means: 'Describes the rain of the months before the chosen date.',
    tells: 'Helps to understand the current situation.',
    limits: 'It does not anticipate future rain. The Outlook section covers that.',
  },
  seasonalForecast: {
    plain: 'Seasonal forecast: what could happen',
    term: 'Probabilistic seasonal forecast (3 months)',
    means: 'Estimates how the next 3 months could compare with usual, expressed as probabilities.',
    tells: 'Helps to anticipate whether the season leans drier or wetter, warmer or cooler.',
    limits:
      'It is not the weather forecast for a given day and does not say how much rain will fall. Its skill is limited and changes with region and time of year.',
  },
  terciles: {
    plain: 'Scenarios: below, near or above normal',
    term: 'Tercile probabilities (below normal, normal, above normal)',
    means:
      'The reference years are split into three equal groups: the lowest, the middle and the highest. The forecast gives the probability that the next season falls in each group.',
    tells:
      'With no information at all, each scenario would have 33 %. The further a probability is from 33 %, the more the forecast leans toward that scenario.',
    limits:
      'The most likely scenario is not certain: with 45 % for “below normal” there is still a 55 % chance of normal or above. It does not give exact amounts.',
  },
  iri: {
    plain: 'Calibrated forecast from Columbia University',
    term: 'IRI (Columbia Climate School), NMME with ELR calibration (extended logistic regression)',
    means:
      'Starts from the NMME models and adjusts their probabilities with a statistical method, so that they better reflect how well those models did in the past.',
    tells: 'Gives more moderate probabilities than the uncalibrated ensemble.',
    limits:
      'Cells of about 110 km. The detailed documentation, reference period and licence could not be verified in this version.',
    source: 'IRI Data Library, NMME_Seasonal_Forecast (Precipitation_ELR, Temperature_ELR).',
  },
  nmme: {
    plain: 'North American model ensemble, uncalibrated',
    term: 'NMME (North American Multi-Model Ensemble), 79-member ensemble probabilities, NOAA CPC',
    means: 'Counts how many of the 79 scenarios simulated by several climate models fall in each category.',
    tells: 'Shows where the raw models point.',
    limits:
      'Being uncalibrated, it can express more confidence than the models’ real skill justifies; that is why probabilities close to 100 % appear. Cells of about 110 km.',
    source: 'NOAA Climate Prediction Center, NMME/prob/netcdf. Terciles from the 1982–2010 hindcasts.',
  },
  outlookCells: {
    plain: 'Forecast scale: zones of about 110 km',
    term: '1° latitude-longitude grid',
    means: 'Each forecast cell covers a zone of about 110 × 110 km.',
    tells: 'Describes the tendency of a wide zone, not of a specific place.',
    limits:
      'It does not resolve municipalities or small departments: Choluteca and Valle fall inside a few cells shared with other zones.',
  },
};

/** Legend class names in English, keyed by the catalog legend class ids (beta translation). */
export const spiClassesEn: Readonly<Record<SpiClassId, string>> = {
  dry_3: 'Extreme rain deficit',
  dry_2: 'Severe deficit',
  dry_1: 'Moderate deficit',
  normal: 'Near usual',
  wet_1: 'Moderate excess',
  wet_2: 'High excess',
  wet_3: 'Extreme rain excess',
};

export const notMeasuredEn =
  'The drought indicator measures rain only: it does not measure soil moisture, crop condition, pastures, water availability or losses.';
