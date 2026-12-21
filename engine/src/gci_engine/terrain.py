"""Offline terrain for the web map: elevation tiles around Honduras. Geographic context, never climate data.

    python -m gci_engine.terrain plan | fetch | build | publish | verify | contours

plan     HEAD of every tile -> data/original/terrain/plan.json
fetch    files unchanged -> data/original/terrain/terrarium/, provenance in fetch_log.jsonl
build    flat sea, light smoothing, whole metres -> data/processed/terrain/<terrain_id>/
publish  latest build -> web/public/terrain/
verify   SHA-256 of every published tile, and of the contour lines if any, against index.json
contours lines every 250 m from the published tiles -> web/public/terrain/contours.json; run again after publish

The source, its allow-list and the download are in terrain_source.py; the PNG codec is in terrain_png.py; the
contour lines are in terrain_contours.py and contours.py.
"""
from __future__ import annotations

import argparse
import json
import re
import shutil
import sys
import time
import uuid
from collections import Counter
from collections.abc import Callable
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from . import config, terrain_source
from .rangeio import FileChangedError
from .terrain_png import PngError, decode_png, decode_terrarium, encode_png, encode_terrarium, png_size
from .terrain_source import (COVERAGE_BBOX, SOURCES, ServiceError, Tile, load_originals, read_json, sha256_hex,
                             utc_now, write_text)
from .validate import GuardError

ORIGINAL_DIR = config.ORIGINAL_DIR / "terrain"
PROCESSED_DIR = config.PROCESSED_DIR / "terrain"
WEB_TERRAIN_DIR = config.REPO_ROOT / "web" / "public" / "terrain"
TEMPORARY = re.compile(r"terrain-(staging|previous)-[0-9a-f]{8}\.tmp")  # folders that publish makes beside it
CONTOURS_FILE = re.compile(r"[a-z0-9][a-z0-9_-]*\.json")  # contour lines: a plain JSON file beside index.json

SCHEMA_VERSION = "1.0.0"
TILE_SIZE = 256
SEA_MODES = ("flat", "bathymetry")  # flat: everything below 0 m becomes 0 m
SEA_MODE = "flat"
SMOOTHING_SIGMA_PX = 0.7
KERNEL_RADIUS = 3  # pixels; beyond it the weights round to 0
KERNEL_SCALE = 1 << 14
ELEVATION_RANGE_M = (-11000, 8900)  # documented range of the source; void pixels decode to -32768

SERVICE = {
    "name": "Terrain Tiles (Tilezen Joerd), AWS Open Data",
    "url": "https://registry.opendata.aws/terrain-tiles/",
    "attribution_url": "https://github.com/tilezen/joerd/blob/master/docs/attribution.md",
}
NOTE = ("Solo contexto geográfico: no es un dato climático. Elevación suavizada y redondeada a 1 m para "
        "visualización; no sirve para navegación ni para mediciones.")


# ---------------------------------------------------------------- elevation processing

def gaussian_kernel() -> np.ndarray:
    """Gaussian weights as whole numbers that add up to KERNEL_SCALE.

    Source elevations are multiples of 1/256 m, so with whole weights float64 holds every sum exactly: a
    constant surface comes out identical, also beside a missing tile, and tile order cannot matter.
    """
    d = np.arange(-KERNEL_RADIUS, KERNEL_RADIUS + 1)
    g = np.exp(-0.5 * (d / SMOOTHING_SIGMA_PX) ** 2)
    k = np.rint(g / g.sum() * KERNEL_SCALE)
    k[KERNEL_RADIUS] += KERNEL_SCALE - k.sum()
    return k


def _convolve(a: np.ndarray, kernel: np.ndarray) -> np.ndarray:
    """Convolution with a symmetric kernel along the first axis; nothing exists beyond the edges."""
    out = kernel[KERNEL_RADIUS] * a
    for d in range(1, KERNEL_RADIUS + 1):
        out[d:] += kernel[KERNEL_RADIUS + d] * a[:-d]
        out[:-d] += kernel[KERNEL_RADIUS + d] * a[d:]
    return out


def smooth(elevation: np.ndarray, valid: np.ndarray) -> np.ndarray:
    """Gaussian mean of the valid pixels around each valid pixel (normalised convolution).

    A missing pixel has weight 0: it lowers the divisor too, so it never acts as an elevation of 0 m.
    """
    k = gaussian_kernel()
    total, weight = (_convolve(_convolve(a, k).T, k).T
                     for a in (np.where(valid, elevation, 0).astype(np.float64), valid.astype(np.float64)))
    return np.divide(total, weight, out=np.zeros_like(total), where=valid)


def shape_elevation(elevation: np.ndarray, valid: np.ndarray, sea_mode: str = SEA_MODE) -> np.ndarray:
    """Sea rule, smoothing, and the sea rule again.

    Pixels at or below 0 m in the source are sea. The second pass keeps land from spilling over the sea and
    keeps the coast at or above 0 m.
    """
    if sea_mode not in SEA_MODES:
        raise ValueError(f"unknown sea mode {sea_mode!r}: use one of {SEA_MODES}")
    flat, sea = sea_mode == "flat", elevation <= 0
    out = smooth(np.where(sea, 0, elevation) if flat else elevation, valid)
    return np.where(sea, 0 if flat else np.minimum(out, 0), np.maximum(out, 0))


@dataclass(frozen=True)
class Mosaic:
    """Elevations of one zoom level on one grid, inside a border of KERNEL_RADIUS missing pixels.

    ``valid`` is False where no tile exists.
    """

    x0: int
    y0: int
    elevation: np.ndarray
    valid: np.ndarray

    def window(self, tile: Tile) -> tuple[np.ndarray, np.ndarray]:
        """Elevation and mask of a tile plus the border that its smoothing needs."""
        top, left = (tile.y - self.y0) * TILE_SIZE, (tile.x - self.x0) * TILE_SIZE
        side = TILE_SIZE + 2 * KERNEL_RADIUS
        area = np.s_[top:top + side, left:left + side]
        return self.elevation[area], self.valid[area]


def assemble(tiles: dict[Tile, np.ndarray]) -> Mosaic:
    """Mosaic of the tiles of one zoom level."""
    x0, y0 = min(t.x for t in tiles), min(t.y for t in tiles)
    rows, cols = max(t.y for t in tiles) - y0 + 1, max(t.x for t in tiles) - x0 + 1
    shape = tuple(n * TILE_SIZE + 2 * KERNEL_RADIUS for n in (rows, cols))
    mosaic = Mosaic(x0, y0, np.zeros(shape, np.float32), np.zeros(shape, bool))
    core = np.s_[KERNEL_RADIUS:-KERNEL_RADIUS, KERNEL_RADIUS:-KERNEL_RADIUS]
    for tile, block in tiles.items():
        elevation, valid = mosaic.window(tile)
        elevation[core], valid[core] = block, True
    return mosaic


def read_tile(tile: Tile, body: bytes) -> np.ndarray:
    """Elevations of one original tile. Its size is checked before the image is decoded, its range after."""
    try:
        width, height, _ = png_size(body)
        if (width, height) != (TILE_SIZE, TILE_SIZE):
            raise PngError(f"{width} x {height} pixels instead of {TILE_SIZE} x {TILE_SIZE}")
        elevation = decode_terrarium(decode_png(body))
    except PngError as e:
        raise GuardError(f"tile {tile.key}: {e}") from e
    low, high = ELEVATION_RANGE_M
    if elevation.min() < low or elevation.max() > high:
        raise GuardError(f"tile {tile.key}: elevations outside the range of the source, {low} to {high} m")
    return elevation


def build_level(originals: dict[Tile, bytes], sea_mode: str) -> dict[str, bytes]:
    """Output files of one zoom level. Tiles with nothing above or below sea level are left out."""
    mosaic = assemble({tile: read_tile(tile, body) for tile, body in originals.items()})
    core = np.s_[KERNEL_RADIUS:-KERNEL_RADIUS, KERNEL_RADIUS:-KERNEL_RADIUS]
    files = {}
    for tile in originals:
        metres = np.rint(shape_elevation(*mosaic.window(tile), sea_mode)[core])
        if metres.any():
            files[tile.key] = encode_png(encode_terrarium(metres))
    return files


# ---------------------------------------------------------------- build

def terrain_id(tiles: dict[str, dict]) -> str:
    """Identifier derived only from the content of the tiles."""
    return "hnd-dem-" + sha256_hex("\n".join(sorted(t["sha256"] for t in tiles.values())).encode())[:10]


def make_index(files: dict[str, bytes], sources: dict[str, list[str]], sea_mode: str) -> dict:
    """Description of the package. ``bounds`` is the box requested at the lowest zoom, which every tile touches;
    the ``tiles`` of a source counts the published tiles made with it."""
    tiles = {key: {"sha256": sha256_hex(body), "bytes": len(body)} for key, body in files.items()}
    used = Counter(s for key in files for s in {name.partition("/")[0] for name in sources[key]})
    zooms = [int(key.partition("/")[0]) for key in files]
    return {
        "schema_version": SCHEMA_VERSION,
        "terrain_id": terrain_id(tiles),
        "created_utc": utc_now(),
        "encoding": "terrarium",
        "tile_size": TILE_SIZE,
        "min_zoom": min(zooms),
        "max_zoom": max(zooms),
        "bounds": list(COVERAGE_BBOX[min(COVERAGE_BBOX)]),
        "sea": sea_mode,
        "vertical": {"units": "m", "quantization_m": 1, "smoothing": f"gaussian sigma {SMOOTHING_SIGMA_PX} px"},
        "official": False,
        "note": NOTE,
        "service": SERVICE,
        "sources": [{"id": s, **meta, "tiles": used[s]} for s, meta in SOURCES.items() if used[s]],
        "tiles": tiles,
    }


def build(doc: dict, original_dir: Path, processed_dir: Path, sea_mode: str = SEA_MODE, log=print) -> Path:
    """Build the package of a plan from the stored originals, which are only read. Returns its folder."""
    originals, sources = load_originals(doc, original_dir)
    files: dict[str, bytes] = {}
    for z in sorted({t.z for t in originals}):
        level = {t: body for t, body in originals.items() if t.z == z}
        done = build_level(level, sea_mode)
        files |= done
        log(f"z{z}: {len(done)} tiles, {sum(map(len, done.values())) / 1e6:.2f} MB; "
            f"{len(level) - len(done)} omitted (only sea level)")
    if not files:
        raise GuardError("every tile is flat at sea level: nothing to build")
    index = make_index(files, sources, sea_mode)
    out = processed_dir / index["terrain_id"]
    for key, body in files.items():
        path = out / f"{key}.png"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(body)
    text = json.dumps(index, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n"
    write_text(out / "index.json", text)  # last: it marks a complete build
    verify(out)
    log(f"terrain {index['terrain_id']}: {len(files)} tiles, {sum(map(len, files.values())) / 1e6:.2f} MB -> {out}")
    return out


def latest_build(processed_dir: Path) -> Path:
    """Most recent complete build."""
    found = [(read_json(p)["created_utc"], p.stat().st_mtime_ns, p.parent)
             for p in processed_dir.glob("hnd-dem-*/index.json")]
    if not found:
        raise GuardError(f"no terrain build in {processed_dir}: run build first")
    return max(found)[-1]


# ---------------------------------------------------------------- publish and verify

def _is_link(path: Path) -> bool:
    """Symbolic link or Windows junction: a name that leads to another place."""
    return path.is_symlink() or path.is_junction()


def _tree(root: Path) -> tuple[list[Path], list[Path]]:
    """Folders and files below ``root``, every folder before its content. A link is an error, never followed."""
    folders, files, pending = [], [], [root] if root.is_dir() else []
    while pending:
        for path in pending.pop().iterdir():
            if _is_link(path):
                raise GuardError(f"{path} is a link: only plain files and folders are handled")
            if path.is_dir():
                folders.append(path)
                pending.append(path)
            else:
                files.append(path)
    return folders, files


def _files(root: Path) -> set[str]:
    """Relative paths of the files below a folder."""
    return {p.relative_to(root).as_posix() for p in _tree(root)[1]}


def _contours_entry(index: dict) -> dict | None:
    """The optional entry of the contour lines (terrain_contours.py). It must name a plain JSON file beside
    index.json and give its size and SHA-256."""
    if "contours" not in index:
        return None
    entry = index["contours"]
    name = entry.get("file") if isinstance(entry, dict) else None
    if (not isinstance(name, str) or not CONTOURS_FILE.fullmatch(name) or name == "index.json"
            or type(entry.get("bytes")) is not int or entry["bytes"] < 0
            or not isinstance(entry.get("sha256"), str) or not re.fullmatch(r"[0-9a-f]{64}", entry["sha256"])):
        raise GuardError(f"the contours entry of index.json does not name a plain JSON file with its size and "
                         f"SHA-256: {name!r}")
    return entry


def verify(root: Path) -> dict:
    """Recompute the SHA-256 of every tile, and of the contour lines if the index lists them, against index.json.

    Missing and unlisted files, links, an identifier that does not match the tiles and a source outside the
    allow-list are rejected too.
    """
    present = _files(root)
    if "index.json" not in present:
        raise GuardError(f"missing index.json in {root}")
    index = read_json(root / "index.json")
    listed = {f"{key}.png": meta for key, meta in index["tiles"].items()}
    contours = _contours_entry(index)
    if contours is not None:
        listed[contours["file"]] = contours
    if present - {"index.json"} != listed.keys():
        missing, extra = sorted(listed.keys() - present)[:5], sorted(present - {"index.json"} - listed.keys())[:5]
        raise GuardError(f"files missing: {missing}; not listed: {extra}")
    for name, meta in listed.items():
        body = (root / name).read_bytes()
        if len(body) != meta["bytes"] or sha256_hex(body) != meta["sha256"]:
            raise GuardError(f"checksum mismatch: {name.removesuffix('.png')}")
    if index["terrain_id"] != terrain_id(index["tiles"]):
        raise GuardError("terrain_id does not correspond to the tiles of the index")
    named = [s["id"] for s in index["sources"]]
    if not named or set(named) - set(SOURCES):
        raise GuardError(f"sources of the index are not all on the allow-list {sorted(SOURCES)}: {named}")
    return index


def guard_target(dest: Path) -> None:
    """Only <repo>/web/public/terrain may be replaced, whatever the caller or the constant say, and only as
    a plain folder: a link at terrain, public or web would lead to another place."""
    target = dest.resolve()
    if target != WEB_TERRAIN_DIR.resolve() or target.parts[-3:] != ("web", "public", "terrain"):
        raise GuardError(f"refusing to replace {dest}: only web/public/terrain can be published")
    if any(_is_link(p) for p in (WEB_TERRAIN_DIR, *WEB_TERRAIN_DIR.parents[:2])):
        raise GuardError(f"refusing to replace {dest}: a link stands in its path")


def _patiently(action: Callable[[], object]) -> None:
    """Retry a file operation while Windows denies it because another program is reading."""
    for wait in (0.2, 0.5, 1, 2, 4):
        try:
            action()
            return
        except PermissionError:
            time.sleep(wait)
    action()


def _move(src: Path, dst: Path) -> None:
    dst.parent.mkdir(parents=True, exist_ok=True)
    _patiently(lambda: src.rename(dst))


def _remove_temporary(folder: Path) -> None:
    """Delete a temporary folder of `publish`. Any other path, and a link with such a name, is refused."""
    if folder.parent != WEB_TERRAIN_DIR.parent or not TEMPORARY.fullmatch(folder.name) or _is_link(folder):
        raise GuardError(f"refusing to delete {folder}")
    if folder.exists():
        _patiently(lambda: shutil.rmtree(folder))


def _remove_empty_folders(root: Path) -> list[Path]:
    """Delete the folders below ``root`` that hold no file, and ``root`` itself if nothing is left in it.

    Returns the ones that could not be deleted because another program has them open. They are left: an
    empty folder changes nothing.
    """
    left = []
    for folder in [*reversed(_tree(root)[0]), root]:
        if folder.is_dir() and not any(folder.iterdir()):
            try:
                _patiently(folder.rmdir)
            except OSError:
                left.append(folder)
    return left


def _undo(moves: list[tuple[Path, Path]]) -> list[Path]:
    """Put back, last first, every file that was moved. Returns the ones that could not be put back."""
    stuck = []
    for src, dst in reversed(moves):
        if dst.is_file() and not src.exists():
            try:
                _move(dst, src)
            except OSError:
                stuck.append(src)
    return stuck


def _swap(staging: Path, dest: Path, previous: Path) -> None:
    """Move the published files to ``previous`` and the staged ones to ``dest``, index.json last.

    Files move one by one because Windows denies renaming a folder that another program watches, as the dev
    server does with web/public. If a move or the final check fails, every move is undone; a file that cannot
    be put back stays in ``previous``, and the error says so.
    """
    old, new = _files(dest), _files(staging)
    moves = [(a / rel, b / rel) for rel in sorted(old | new, key=lambda r: (r == "index.json", r))
             for a, b, there in ((dest, previous, rel in old), (staging, dest, rel in new)) if there]
    try:
        for src, dst in moves:
            _move(src, dst)
        verify(dest)
    except BaseException as e:
        stuck = _undo(moves)
        if stuck:
            raise GuardError(f"publish failed ({e}) and {len(stuck)} files could not be put back: "
                             f"the previous copy is in {previous}") from e
        raise


def _clear(dest: Path, staging: Path, previous: Path, published: bool) -> list[Path]:
    """Delete what a run of `publish` leaves beside and inside ``dest``. Returns what is still in use.

    After a publication every temporary folder goes, also those of interrupted runs. After a failure only
    the staged copy goes: files that could not be put back stay in ``previous``.
    """
    temporary = [p for p in dest.parent.iterdir() if TEMPORARY.fullmatch(p.name) and not _is_link(p)]
    left = [] if published else _remove_empty_folders(previous)
    for folder in temporary if published else [staging]:
        try:
            _remove_temporary(folder)
        except OSError:
            left.append(folder)
    return left + _remove_empty_folders(dest)


def publish(build_dir: Path, dest: Path | None = None, log=print) -> Path:
    """Replace web/public/terrain with a verified copy of a build. ``dest`` can only name that same folder.

    The copy is written and verified in a sibling folder before any published file is touched. The sibling
    names end in .tmp, which .gitignore excludes. A folder that cannot be deleted because another program has
    it open is named in the log and left for the next run: it never changes the outcome.
    """
    guard_target(WEB_TERRAIN_DIR if dest is None else dest)
    dest = WEB_TERRAIN_DIR
    verify(build_dir)
    _files(dest)  # stops at a link inside the published copy, before anything is written
    tag = uuid.uuid4().hex[:8]
    staging, previous = (dest.with_name(f"terrain-{role}-{tag}.tmp") for role in ("staging", "previous"))
    published = False
    try:
        shutil.copytree(build_dir, staging)
        index = verify(staging)
        _swap(staging, dest, previous)
        published = True
    finally:
        left = _clear(dest, staging, previous, published)
        if left:
            log(f"not deleted, in use by another program: {', '.join(map(str, left))}")
    log(f"published {index['terrain_id']}: {len(index['tiles'])} tiles -> {dest}")
    return dest


# ---------------------------------------------------------------- command line

def _read_plan() -> dict:
    path = ORIGINAL_DIR / "plan.json"
    if not path.exists():
        raise GuardError(f"no plan in {path}: run plan first")
    return read_json(path)


def cmd_plan(a: argparse.Namespace) -> None:
    doc = terrain_source.plan(terrain_source.honduras_tiles(), terrain_source.send_request)
    write_text(ORIGINAL_DIR / "plan.json", json.dumps(doc, indent=1, ensure_ascii=False) + "\n")


def cmd_fetch(a: argparse.Namespace) -> None:
    terrain_source.fetch(_read_plan(), ORIGINAL_DIR, terrain_source.send_request)


def cmd_build(a: argparse.Namespace) -> None:
    build(_read_plan(), ORIGINAL_DIR, PROCESSED_DIR, a.sea)


def cmd_publish(a: argparse.Namespace) -> None:
    publish(latest_build(PROCESSED_DIR))


def cmd_verify(a: argparse.Namespace) -> None:
    index = verify(WEB_TERRAIN_DIR)
    size = sum(t["bytes"] for t in index["tiles"].values())
    print(f"OK: {index['terrain_id']}, {len(index['tiles'])} tiles, {size / 1e6:.2f} MB")


def main(argv: list[str] | None = None) -> int:
    from . import terrain_contours  # imported here, not at the top: that module builds on this one
    ap = argparse.ArgumentParser(prog="python -m gci_engine.terrain", description="Terrain tiles for the web map")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for fn in (cmd_plan, cmd_fetch, cmd_build, cmd_publish, cmd_verify):
        s = sub.add_parser(fn.__name__.removeprefix("cmd_"))
        s.set_defaults(fn=fn)
        if fn is cmd_build:
            s.add_argument("--sea", choices=SEA_MODES, default=SEA_MODE)
    terrain_contours.add_command(sub)
    a = ap.parse_args(argv)
    try:
        a.fn(a)
    except (GuardError, FileChangedError, ServiceError, OSError) as e:
        print(f"stopped: {e}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
