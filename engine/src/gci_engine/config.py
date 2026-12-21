"""Static configuration of the Climate Data Engine.

Everything scientific here comes from the project documentation (docs/09, docs/10, ADR-0002,
ADR-0007, ADR-0008, ADR-0012, ADR-0015). Nothing is inferred at run time.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path

ENGINE_VERSION = "0.1.0"
SCHEMA_VERSION = "2.3.0"  # 2.3: enso/roni.json, ENSO analog years (ADR-0025)
#                            2.2: compendium/<product>.json, band and position between years (ADR-0024)
#                            2.1: outlook has several seasons (ADR-0017 amendment); 1.1: values/*.json carries per-cell classes from unrounded values
#                            1.2: context.geojson, neighbouring countries as map context only (ADR-0018)
#                            2.0: multi-year package, stats/ and values/ per product and year (ADR-0015 amendment)
USER_AGENT = "GCI-climate-data-engine/0.1 (offline batch; partial extraction by HTTP Range)"

# Repository paths (engine/src/gci_engine/config.py -> repo root is parents[3])
REPO_ROOT = Path(__file__).resolve().parents[3]
DATA_DIR = REPO_ROOT / "data"
ORIGINAL_DIR = DATA_DIR / "original"
PROCESSED_DIR = DATA_DIR / "processed"
SYNTHETIC_DIR = DATA_DIR / "synthetic"
BOUNDARY_DIR = ORIGINAL_DIR / "boundaries"
WEB_DATA_DIR = REPO_ROOT / "web" / "public" / "data"
RUN_DIR = DATA_DIR / "run"  # fetch.lock: one provider run (plan, fetch, check-revisions) at a time

GDO_BASE = "https://drought.emergency.copernicus.eu/data/Drought_Observatories_datasets/"

# Download pace and HTTP policy towards the provider (design note
# docs/research/2026-12-17-historial-1991-2025-diseno.md §3.1, findings D5 and D7).
# PROVISIONAL: these values are pending the owner's approval (design note §9, question 2).
REQUEST_DELAY_S = 1.0  # minimum pause between two HTTP requests (HEAD, listing, Range)
FILE_PAUSE_S = 10.0  # pause between two file extractions in `fetch`
RANGE_BLOCK_BYTES = 64 * 1024  # Range block; contiguous missing blocks are still merged into one request
RANGE_CACHE_BYTES = 64 * 1024 * 1024  # bounded block cache per open file
HTTP_RETRIES = 4  # attempts per request, only for network errors, 5xx and 429
RETRY_AFTER_MAX_S = 900.0  # a longer Retry-After is not waited for: the request fails instead
FILE_RETRIES = 2  # retries at the end of a run for a file that changed while it was read
FETCH_ORDER = ("spc03", "spa03")  # strictly serial: ascending year, CHIRPS then ERA5

# Extraction window for Honduras (docs/09 §9): lon/lat bounds of cell CENTRES to read.
HND_WINDOW = dict(minlon=-89.6, minlat=12.7, maxlon=-82.9, maxlat=17.8)

EARTH_RADIUS_KM = 6371.0088  # sphere used for cell areas (docs/09, gci_zonal.py)

# Coarse-resolution warning: fewer than this many full-cell equivalents (DEC-06, provisional).
COARSE_CELL_EQUIVALENTS = 3.0

# Display rounding of cell values in values/*.json (ADR-0015). Statistics use unrounded values.
DISPLAY_DECIMALS = 3


@dataclass(frozen=True)
class Product:
    id: str
    folder: str
    short_name: str
    title: str
    source_dataset: str
    resolution_deg: float
    sea_mask: bool
    notes: list[str] = field(default_factory=list)


# ADR-0008: the allow-list. Only these two products may ever enter a package.
PRODUCTS: dict[str, Product] = {
    "spc03": Product(
        id="spc03",
        folder="GDO_CHIRPS_Standardized_Precipitation_Index_SPI3/ver3-0-0",
        short_name="SPI-3 CHIRPS",
        title="Standardized Precipitation Index (SPI-3), CHIRPS",
        source_dataset="CHIRPS v3 (precipitation estimates from satellite and stations)",
        resolution_deg=0.05,
        sea_mask=True,
    ),
    "spa03": Product(
        id="spa03",
        folder="GDO_ERA5_Standardized_Precipitation_Index_SPI3/ver2-0-0",
        short_name="SPI-3 ERA5",
        title="Standardized Precipitation Index (SPI-3), ERA5",
        source_dataset="ERA5 reanalysis (ECMWF / Copernicus Climate Change Service)",
        resolution_deg=0.25,
        sea_mask=False,
    ),
}
ALLOWED_PRODUCTS = frozenset(PRODUCTS)

# ADR-0008: identifiers that must never appear in a package (soil moisture and derivatives).
FORBIDDEN_TOKENS = ("smang", "smian", "smand", "soil_moisture", "soil-moisture", "soilmoisture")

BASELINE = {
    "value": "1991-2020",
    "source": "Configuración del producto en el portal del proveedor; no figura en los archivos NetCDF.",
}

LICENCE = {
    "id": "CC-BY-4.0",
    "name": "Creative Commons Attribution 4.0 International",
    "attribution": "(c) European Union, Joint Research Centre",
    "modification_notice": (
        "GCI extrae una ventana de Honduras de los archivos del proveedor y calcula estadísticas "
        "regionales; los valores de celda se redondean a 0.001 para visualización."
    ),
    "terms_note": (
        "Términos del sitio CEMS: información con fines informativos. La redistribución de productos "
        "derivados no está confirmada por el proveedor (DEC-16/DEC-34)."
    ),
}

# Provider values_legend (docs/09 §6, docs/12 §8). Class edges; palette is the project's own (ADR-0019):
# diverging rust/ochre to blue through a warm neutral, readable on the dark and the light map. Adjacent
# classes checked with the dataviz validator: normal-vision ΔE ≥ 16.6; protan ≥ 14.4, deutan ≥ 16.8,
# tritan ≥ 15.9. Colours only: edges, ids, labels and the interval convention are unchanged.
# Interval convention (documented): v <= -2 | -2 < v <= -1.5 | -1.5 < v <= -1 | -1 < v < 1 |
# 1 <= v < 1.5 | 1.5 <= v < 2 | v >= 2.  Consistent with "<= -1 drier" and ">= 1 wetter".
LEGEND_CLASSES = [
    {"id": "dry_3", "min": None, "max": -2.0, "label": "≤ −2", "group": "drier", "color": "#6a2810"},
    {"id": "dry_2", "min": -2.0, "max": -1.5, "label": "−2 a −1.5", "group": "drier", "color": "#ad5530"},
    {"id": "dry_1", "min": -1.5, "max": -1.0, "label": "−1.5 a −1", "group": "drier", "color": "#d6a058"},
    {"id": "normal", "min": -1.0, "max": 1.0, "label": "−1 a 1", "group": "near_normal", "color": "#e0dbcf"},
    {"id": "wet_1", "min": 1.0, "max": 1.5, "label": "1 a 1.5", "group": "wetter", "color": "#84b3db"},
    {"id": "wet_2", "min": 1.5, "max": 2.0, "label": "1.5 a 2", "group": "wetter", "color": "#447db6"},
    {"id": "wet_3", "min": 2.0, "max": None, "label": "≥ 2", "group": "wetter", "color": "#1c4a85"},
]
NO_DATA_COLOR = "#a9b0b6"

BOUNDARY_SOURCES = {
    "admin0": {
        "file": "ne_10m_admin_0_countries.zip",
        "url": "https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_0_countries.zip",
        "key_field": "ADM0_A3",
        "key": "HND",
    },
    "admin1": {
        "file": "ne_10m_admin_1_states_provinces.zip",
        "url": "https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_1_states_provinces.zip",
        "key_field": "adm0_a3",
        "key": "HND",
    },
}
BOUNDARY_META = {
    "dataset": "Natural Earth",
    "version": "5.1.1",
    "scale": "1:10m",
    "licence": "Dominio público",
    "official": False,
    "note": (
        "Límites de Natural Earth, no oficiales. Difieren de geoBoundaries en ~2.2 % del área "
        "y hasta ~20 km en algunos tramos (auditoría, doc 10)."
    ),
}

# Departments highlighted as the demonstration case (ADR-0011, ADR-0012).
DEMO_REGIONS = ("HN-CH", "HN-VA")

# Map context (ADR-0018): the countries around Honduras, drawn as plain geography in the web map.
# Geometry only: no statistics, values or analysis are produced outside Honduras.
# Lon/lat extent of the web map (its maxBounds): wide enough for a tall phone screen to frame all of Honduras.
CONTEXT_BBOX = (-97.0, 6.5, -75.5, 23.0)
CONTEXT_SIMPLIFY_DEG = 0.002  # ≈ 200 m, invisible at the map's zoom levels
CONTEXT_PRECISION = 4  # decimals kept in the coordinates (≈ 10 m)
CONTEXT_META = {
    "dataset": "Natural Earth",
    "version": "5.1.1",
    "scale": "1:10m",
    "licence": "Dominio público",
    "official": False,
    "purpose": "Solo contexto geográfico del mapa: países vecinos sin datos ni análisis climático.",
}

METHOD = {
    "id": "m3_exact_area_weighted_v1",
    "status": "provisional",
    "decision": "DEC-05",
    "description": (
        "Media ponderada por área de los valores de celda válidos: peso = fracción de la celda dentro "
        "de la región × área esférica de la celda (R = 6371.0088 km). No es un índice estandarizado "
        "de la región; es un resumen espacial del SPI de las celdas."
    ),
}

# Static limitations shown in the interface (docs/12 §8). Text is data, in Spanish (ADR-0010). The ones that depend
# on the package (period covered, baseline, software versions, no cross-year statistics) are generated by
# coverage.generate() when the package is built.
LIMITATIONS = [
    {"id": "partial_extraction", "text": "Los datos son extracciones parciales (ventana de Honduras) de los archivos anuales del proveedor, no copias completas."},
    {"id": "not_official_boundaries", "text": "Los límites (Natural Earth 5.1.1) no son oficiales; difieren de geoBoundaries en ~2.2 % del área."},
    {"id": "no_municipal", "text": "No hay estadísticas municipales: la resolución de los datos solo permite resúmenes por país y departamento (ADR-0012)."},
    {"id": "products_not_independent", "text": "CHIRPS v3 incorpora información de ERA5: su coincidencia no es una confirmación independiente."},
    {"id": "era5_no_sea_mask", "text": "ERA5 no tiene máscara de mar y su celda de 0.25° es gruesa: ~28 % del área de Honduras cae en celdas parciales."},
    {"id": "chirps_grid_scale", "text": "La malla de 0.05° de CHIRPS no equivale a su escala real de información."},
    {"id": "actualized_undefined", "text": "El término 'actualized' que usa el proveedor no tiene una definición documentada."},
    {"id": "values_revisable", "text": "El proveedor reescribe sus archivos: los valores pueden cambiar en revisiones posteriores."},
    {"id": "spatial_mean_not_spi", "text": "La media regional del SPI es un resumen espacial, no un SPI calculado para la región."},
    {"id": "provisional_method", "text": "El método de agregación (M3) es provisional hasta su confirmación (DEC-05)."},
    {"id": "no_forecast", "text": "Estos datos son indicadores históricos (observación/reanálisis). No son pronósticos."},
]
