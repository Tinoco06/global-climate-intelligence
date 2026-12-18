"""Contour lines of the published terrain for the web map: every 250 m, traced on the local elevation tiles.

    python -m gci_engine.terrain contours [--zoom 8] [--tolerance PX]

Geographic context only, never climate data. The published tiles are smoothed and rounded to whole metres, so
the lines are approximate and serve neither navigation nor measurement.

1. The tiles of one zoom level that overlap the clip box (the map's maxBounds) are read from
   web/public/terrain/. Each one must match its size and SHA-256 in index.json before it is decoded.
2. Their pixel centres form one grid, cut to the box; where no tile was published there is no data. Sea, at
   0 m and below, counts as 0 m: below every level, whatever its depth.
3. Marching squares for every level (contours.py), Douglas-Peucker in pixels of that zoom, lines shorter than
   a few pixels dropped, positions in degrees with 5 decimals.
4. contours.json is written beside the tiles, then its entry in index.json; each file is replaced whole.
   Publishing the terrain again replaces the folder and drops both: run this step again after it.
"""
from __future__ import annotations

import argparse
import json
import math
from collections import Counter
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from . import config, contours, terrain
from .terrain_source import Tile, read_json, sha256_hex
from .validate import GuardError

FILE_NAME = "contours.json"
INTERVAL_M = 250
MAJOR_INTERVAL_M = 1000
LEVELS_M = tuple(range(INTERVAL_M, 2750 + 1, INTERVAL_M))  # 250 to 2750 m
SOURCE_ZOOM = 8
# Douglas-Peucker, in pixels of the source zoom; one pixel of z8 is about 590 m in Honduras. 1.5 px keeps the file
# near 1 MB (1.0 px: 1.16 MB, 0.5 px: 1.62 MB on the first terrain build), and moves a line by 2.3 screen
# pixels at most at zoom 8.6, the closest framing of the map.
TOLERANCE_PX = 1.5
MIN_LENGTH_PX = 4.0  # lines shorter than this, before simplification, are dropped
DECIMALS = 5  # of the degrees in contours.json, about 1 m
CLIP_BBOX = config.CONTEXT_BBOX  # the map's maxBounds: MAP_MAX_BOUNDS in web/src/domain/scope.ts
NOTE = ("Curvas de nivel derivadas de la elevación suavizada: aproximadas, solo contexto geográfico; "
        "no sirven para navegación ni para mediciones.")

Bbox = tuple[float, float, float, float]  # west, south, east, north in degrees
Window = tuple[int, int, int, int]  # left, top, right and bottom pixel, inclusive


@dataclass(frozen=True)
class Grid:
    """Elevations on the pixel centres of one zoom level. Node (r, c) stands for pixel (left + c, top + r) of
    the world at that zoom; ``valid`` is False where no tile was published."""

    zoom: int
    left: int
    top: int
    elevation: np.ndarray
    valid: np.ndarray

    def lonlat(self, points: np.ndarray) -> np.ndarray:
        """Longitude and latitude of grid positions (x = column, y = row): a node is the centre of its pixel."""
        x, y = self.left + points[:, 0] + 0.5, self.top + points[:, 1] + 0.5
        return np.column_stack(contours.pixel_to_lonlat(x, y, self.zoom, terrain.TILE_SIZE))


# ---------------------------------------------------------------- reading the published tiles

def _listed_tiles(index: object) -> dict[Tile, tuple[object, object]]:
    """Size and SHA-256 of every tile of an index this module understands. Anything else is refused."""
    if (not isinstance(index, dict) or str(index.get("schema_version", "")).split(".")[0] != "1"
            or index.get("encoding") != "terrarium" or index.get("tile_size") != terrain.TILE_SIZE):
        raise GuardError(f"index.json does not describe terrarium tiles of {terrain.TILE_SIZE} pixels, schema 1.x")
    try:
        return {Tile.parse(key): (meta["bytes"], meta["sha256"]) for key, meta in index["tiles"].items()}
    except (AttributeError, KeyError, TypeError, ValueError) as e:
        raise GuardError(f"the tiles of index.json are not valid ({e}): publish the terrain again") from e


def pixel_window(bbox: Bbox, zoom: int) -> Window:
    """The pixels of a zoom level whose centres lie inside a box."""
    west, south, east, north = bbox
    (x0, x1), (y0, y1) = contours.lonlat_to_pixel(np.array([west, east]), np.array([north, south]), zoom,
                                                  terrain.TILE_SIZE)
    return math.ceil(x0 - 0.5), math.ceil(y0 - 0.5), math.floor(x1 - 0.5), math.floor(y1 - 0.5)


def read_tiles(root: Path, listed: dict[Tile, tuple[object, object]], zoom: int,
               window: Window) -> dict[Tile, np.ndarray]:
    """Elevations of the listed tiles of one zoom level that overlap a pixel window. Each file must match its
    size and SHA-256 in the index before it is decoded; paths come from the parsed tile, never from text."""
    left, top, right, bottom = window
    size = terrain.TILE_SIZE
    found = {}
    for tile, (expected_bytes, expected_sha256) in sorted(listed.items()):
        if tile.z != zoom or not (left // size <= tile.x <= right // size and top // size <= tile.y <= bottom // size):
            continue
        path = root / f"{tile.key}.png"
        if not path.is_file():
            raise GuardError(f"tile {tile.key} is listed in index.json but missing: publish the terrain again")
        body = path.read_bytes()
        if len(body) != expected_bytes or sha256_hex(body) != expected_sha256:
            raise GuardError(f"checksum mismatch: {tile.key}")
        found[tile] = terrain.read_tile(tile, body)
    return found


def mosaic(tiles: dict[Tile, np.ndarray], window: Window, zoom: int) -> Grid:
    """One grid of the tiles, cut to the window and to the extent of the tiles; no data between them."""
    size = terrain.TILE_SIZE
    left = max(window[0], min(t.x for t in tiles) * size)
    top = max(window[1], min(t.y for t in tiles) * size)
    right = min(window[2], (max(t.x for t in tiles) + 1) * size - 1)
    bottom = min(window[3], (max(t.y for t in tiles) + 1) * size - 1)
    elevation = np.zeros((bottom - top + 1, right - left + 1))
    valid = np.zeros(elevation.shape, bool)
    for tile, block in tiles.items():
        x0, y0 = tile.x * size, tile.y * size
        cols = slice(max(x0, left), min(x0 + size, right + 1))
        rows = slice(max(y0, top), min(y0 + size, bottom + 1))
        area = np.s_[rows.start - top:rows.stop - top, cols.start - left:cols.stop - left]
        elevation[area] = block[rows.start - y0:rows.stop - y0, cols.start - x0:cols.stop - x0]
        valid[area] = True
    return Grid(zoom, left, top, elevation, valid)


def read_grid(root: Path, index: object, zoom: int = SOURCE_ZOOM, bbox: Bbox = CLIP_BBOX) -> Grid:
    """Grid of the published tiles of one zoom level inside a box, each tile checked against the index."""
    window = pixel_window(bbox, zoom)
    tiles = read_tiles(root, _listed_tiles(index), zoom, window)
    if not tiles:
        raise GuardError(f"no terrain tile at zoom {zoom} inside {tuple(bbox)}: publish the terrain first")
    return mosaic(tiles, window, zoom)


# ---------------------------------------------------------------- lines

def level_lines(grid: Grid, ground: np.ndarray, level: float, tolerance_px: float,
                min_length_px: float) -> list[list[list[float]]]:
    """Positions in degrees of the lines of one level: simplified, without the ones that are too short."""
    lines = []
    for line in contours.trace(ground, grid.valid, level):
        if contours.length(line) < min_length_px:
            continue
        degrees = np.round(grid.lonlat(contours.simplify(line, tolerance_px)), DECIMALS)
        degrees = degrees[np.r_[True, np.any(degrees[1:] != degrees[:-1], axis=1)]]  # repeats after rounding
        if len(degrees) >= 2:
            lines.append(degrees.tolist())
    return lines


def collection(grid: Grid, levels: tuple[int, ...] = LEVELS_M, tolerance_px: float = TOLERANCE_PX,
               min_length_px: float = MIN_LENGTH_PX) -> dict:
    """GeoJSON FeatureCollection of the contour lines, from the lowest level up."""
    if min(levels) <= 0:
        raise ValueError(f"contour levels must be above sea level: {levels}")
    ground = np.maximum(grid.elevation, 0)  # sea counts as 0 m, whatever its depth
    features = [{"type": "Feature", "properties": {"elevation_m": level, "major": level % MAJOR_INTERVAL_M == 0},
                 "geometry": {"type": "LineString", "coordinates": line}}
                for level in sorted(levels) for line in level_lines(grid, ground, level, tolerance_px, min_length_px)]
    return {"type": "FeatureCollection", "features": features}


# ---------------------------------------------------------------- files

def make_entry(body: bytes, zoom: int) -> dict:
    """The entry of contours.json in index.json."""
    return {"file": FILE_NAME, "sha256": sha256_hex(body), "bytes": len(body), "interval_m": INTERVAL_M,
            "major_interval_m": MAJOR_INTERVAL_M, "source_zoom": zoom, "note": NOTE}


def _json_bytes(doc: dict) -> bytes:
    """Compact UTF-8 JSON with a final newline, as the terrain build writes index.json."""
    return (json.dumps(doc, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n").encode("utf-8")


def _replace(path: Path, body: bytes) -> None:
    """Write the whole file or nothing: a sibling .part file takes its place in one step."""
    part = path.with_name(path.name + ".part")
    part.write_bytes(body)
    terrain._patiently(lambda: part.replace(path))  # Windows refuses while another program reads the file


def write_contours(root: Path, zoom: int = SOURCE_ZOOM, tolerance_px: float = TOLERANCE_PX,
                   bbox: Bbox = CLIP_BBOX, log=print) -> dict:
    """Trace the contour lines of the terrain package in ``root`` and write them beside its tiles.

    contours.json goes first and index.json last, as in the build; the whole package is then verified again.
    Nothing is written if a tile does not match the index. Returns the entry added to the index.
    """
    index = read_json(root / "index.json")
    doc = collection(read_grid(root, index, zoom, bbox), LEVELS_M, tolerance_px, MIN_LENGTH_PX)
    body = _json_bytes(doc)
    entry = make_entry(body, zoom)
    _replace(root / FILE_NAME, body)
    _replace(root / "index.json", _json_bytes({**index, "contours": entry}))
    terrain.verify(root)
    per_level = dict(sorted(Counter(f["properties"]["elevation_m"] for f in doc["features"]).items()))
    log(f"contours z{zoom}: {len(doc['features'])} lines, {len(body) / 1e6:.3f} MB, tolerance {tolerance_px} px; "
        f"lines per level {per_level} -> {root / FILE_NAME}")
    return entry


# ---------------------------------------------------------------- command line

def _tolerance(text: str) -> float:
    value = float(text)
    if not (math.isfinite(value) and value >= 0):
        raise argparse.ArgumentTypeError(f"{text!r} is not a number of pixels, 0 or more")
    return value


def cmd_contours(a: argparse.Namespace) -> None:
    terrain.guard_target(terrain.WEB_TERRAIN_DIR)
    write_contours(terrain.WEB_TERRAIN_DIR, a.zoom, a.tolerance)


def add_command(sub: argparse._SubParsersAction) -> None:
    """The `contours` step of python -m gci_engine.terrain."""
    s = sub.add_parser("contours", help="contour lines of the published tiles -> web/public/terrain/contours.json")
    s.add_argument("--zoom", type=int, default=SOURCE_ZOOM,
                   help=f"zoom level of the published tiles that are traced (default {SOURCE_ZOOM})")
    s.add_argument("--tolerance", type=_tolerance, default=TOLERANCE_PX, metavar="PX",
                   help=f"Douglas-Peucker tolerance in pixels of that zoom (default {TOLERANCE_PX})")
    s.set_defaults(fn=cmd_contours)
