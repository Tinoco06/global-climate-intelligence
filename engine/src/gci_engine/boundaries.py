"""Natural Earth boundaries for Honduras: country (admin-0) and 18 departments (admin-1).

ADR-0007: Natural Earth 10 m v5.1.1, public domain, shown as NOT official.
The archives are stored unchanged in data/original/boundaries/.
"""
from __future__ import annotations

import io
import zipfile
from dataclasses import dataclass
from pathlib import Path

import shapefile  # pyshp
import shapely
from shapely.geometry import mapping, shape

from . import config

# SHA-256 of the Natural Earth 5.1.1 archives used in the audit (ADR-0007).
EXPECTED_SHA256 = {
    "ne_10m_admin_0_countries.zip": "ce1ac7036499a0edd641fbc093cd209a98f96a49d2eca8480aaacad35138a7f6",
    "ne_10m_admin_1_states_provinces.zip": "efc59726337323058f9446210adc96673179cd344e053666ee3d28cb58ba2b05",
}


def ensure_archives(boundary_dir: Path = config.BOUNDARY_DIR, log=print) -> None:
    """Download the Natural Earth archives once (stored unchanged) and check their SHA-256."""
    import hashlib
    import urllib.request

    boundary_dir.mkdir(parents=True, exist_ok=True)
    for src in config.BOUNDARY_SOURCES.values():
        p = boundary_dir / src["file"]
        if not p.exists():
            log(f"downloading {src['url']}")
            req = urllib.request.Request(src["url"], headers={"User-Agent": config.USER_AGENT})
            with urllib.request.urlopen(req, timeout=300) as r:
                p.with_suffix(".part").write_bytes(r.read())
            p.with_suffix(".part").replace(p)
        digest = hashlib.sha256(p.read_bytes()).hexdigest()
        if digest != EXPECTED_SHA256[src["file"]]:
            raise RuntimeError(f"{p.name}: SHA-256 {digest} differs from the audited Natural Earth 5.1.1 archive; "
                               "the source may have changed version — review before using it")


@dataclass
class Region:
    id: str  # "HN" or ISO 3166-2, e.g. "HN-CH"
    name: str
    level: str  # "country" | "department"
    geom: shapely.Geometry


def _reader(zip_path: Path) -> shapefile.Reader:
    z = zipfile.ZipFile(zip_path)
    base = [n for n in z.namelist() if n.endswith(".shp")][0][:-4]
    return shapefile.Reader(
        shp=io.BytesIO(z.read(base + ".shp")),
        dbf=io.BytesIO(z.read(base + ".dbf")),
        shx=io.BytesIO(z.read(base + ".shx")),
    )


def _valid(g: shapely.Geometry) -> shapely.Geometry:
    return g if g.is_valid else shapely.make_valid(g)


def load_regions(boundary_dir: Path = config.BOUNDARY_DIR) -> list[Region]:
    """Country first, then the 18 departments sorted by ISO code."""
    a0 = config.BOUNDARY_SOURCES["admin0"]
    r = _reader(boundary_dir / a0["file"])
    names = [f[0] for f in r.fields[1:]]
    hits = [sr for sr in r.iterShapeRecords() if dict(zip(names, sr.record))[a0["key_field"]] == a0["key"]]
    if len(hits) != 1:
        raise RuntimeError(f"expected 1 admin-0 feature for HND, got {len(hits)}")
    regions = [Region("HN", "Honduras", "country", _valid(shape(hits[0].shape.__geo_interface__)))]

    a1 = config.BOUNDARY_SOURCES["admin1"]
    r = _reader(boundary_dir / a1["file"])
    names = [f[0] for f in r.fields[1:]]
    deps = []
    for sr in r.iterShapeRecords():
        rec = dict(zip(names, sr.record))
        if rec[a1["key_field"]] != a1["key"]:
            continue
        deps.append(Region(rec["iso_3166_2"], rec["name"], "department", _valid(shape(sr.shape.__geo_interface__))))
    if len(deps) != 18:
        raise RuntimeError(f"expected 18 departments for Honduras, got {len(deps)}")
    deps.sort(key=lambda d: d.id)
    return regions + deps


@dataclass(frozen=True)
class ContextCountry:
    id: str  # Natural Earth ADM0_A3, e.g. "GTM"
    name: str  # Spanish name from Natural Earth (NAME_ES)
    geom: shapely.Geometry


def _polygonal(g: shapely.Geometry) -> shapely.Geometry | None:
    """Keep only the polygon parts of a clip result (a clip can also yield lines or points on the box edge)."""
    polys = []
    for part in shapely.get_parts(g):
        if part.geom_type == "Polygon":
            polys.append(part)
        elif part.geom_type == "MultiPolygon":
            polys.extend(shapely.get_parts(part))
    polys = [p for p in polys if not p.is_empty and p.area > 0]
    if not polys:
        return None
    return polys[0] if len(polys) == 1 else shapely.MultiPolygon(polys)


def load_context(bbox: tuple[float, float, float, float] = config.CONTEXT_BBOX,
                 boundary_dir: Path = config.BOUNDARY_DIR) -> list[ContextCountry]:
    """Countries around Honduras, clipped to the map extent and simplified (ADR-0018).

    Map context only: these geometries are never used for statistics, values or analysis.
    """
    a0 = config.BOUNDARY_SOURCES["admin0"]
    r = _reader(boundary_dir / a0["file"])
    names = [f[0] for f in r.fields[1:]]
    box = shapely.box(*bbox)
    out = []
    for sr in r.iterShapeRecords():
        rec = dict(zip(names, sr.record))
        code = rec[a0["key_field"]]
        if code == a0["key"]:
            continue
        g = _valid(shape(sr.shape.__geo_interface__))
        if not g.intersects(box):
            continue
        clipped = g.intersection(box).simplify(config.CONTEXT_SIMPLIFY_DEG, preserve_topology=True)
        clipped = _polygonal(shapely.set_precision(clipped, 10 ** -config.CONTEXT_PRECISION))
        if clipped is None:
            continue
        out.append(ContextCountry(code, rec.get("NAME_ES") or rec["NAME"], clipped))
    return sorted(out, key=lambda c: c.id)


def context_geojson(countries: list[ContextCountry]) -> dict:
    """FeatureCollection of the context countries: id, name and level "context", nothing else."""
    return {"type": "FeatureCollection", "features": [
        {"type": "Feature", "id": i,
         "properties": {"id": c.id, "name": c.name, "level": "context"},
         "geometry": mapping(c.geom)}
        for i, c in enumerate(countries)
    ]}


def to_geojson(regions: list[Region], areas_km2: dict[str, float], precision: int = 5) -> dict:
    """FeatureCollection for the web app. Coordinates rounded for size (5 decimals ≈ 1 m)."""
    feats = []
    for i, rg in enumerate(regions):
        geom = shapely.set_precision(rg.geom, 10 ** -precision)
        feats.append({
            "type": "Feature",
            "id": i,
            "properties": {
                "id": rg.id,
                "name": rg.name,
                "level": rg.level,
                "area_km2": round(areas_km2[rg.id], 1),
                "demo": rg.id in config.DEMO_REGIONS,
            },
            "geometry": mapping(geom),
        })
    return {"type": "FeatureCollection", "features": feats}
