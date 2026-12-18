"""Source side of the terrain builder: which tiles, the HTTPS client, the guards and the stored originals.

Source (owner decision of 2026-12-17): "Terrain Tiles" (Tilezen Joerd) on AWS Open Data, terrarium PNG,
256 x 256 pixels, Web Mercator XYZ. Every tile lists the images it was made from. Only SRTM and GMTED2010
(USGS) and ETOPO1 (NOAA), all public domain, are accepted; any other source stops the work.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import http.client
import json
import math
import re
import time
import urllib.error
import urllib.request
from collections import Counter
from collections.abc import Callable, Iterable, Iterator
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from typing import NamedTuple

import shapely

from . import boundaries, config
from .rangeio import FileChangedError
from .validate import GuardError

TILE_URL = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"
SOURCES_HEADER = "x-amz-meta-x-imagery-sources"
MAX_TOTAL_BYTES = 32_000_000  # cap of the approved download: reduce the coverage, never raise it
MAX_CONNECTIONS = 4
DELAY_S = 0.1  # pause of each connection after a request
RETRIES = 4
TIMEOUT_S = 60
RETRY_STATUS = frozenset({408, 429, 500, 502, 503, 504})

# Coverage per zoom level: boxes in degrees (west, south, east, north), then Honduras plus a margin.
COVERAGE_BBOX = {
    5: (-97, 6.5, -75.5, 23),
    6: (-97, 6.5, -75.5, 23),
    7: (-94, 9.5, -78.5, 20.5),
    8: (-92, 11, -80.5, 18.8),
}
COVERAGE_BUFFER_DEG = {9: 0.6, 10: 0.12}

# Licences and credits as stated in docs/attribution.md of the service.
SOURCES = {
    "srtm": {
        "name": "SRTM (Shuttle Radar Topography Mission)",
        "provider": "NASA y NGA; distribuido por el Servicio Geológico de EE. UU. (USGS)",
        "licence": "Dominio público",
        "credit": "SRTM data courtesy of the U.S. Geological Survey",
    },
    "gmted": {
        "name": "GMTED2010 (Global Multi-resolution Terrain Elevation Data 2010)",
        "provider": "Servicio Geológico de EE. UU. (USGS)",
        "licence": "Dominio público",
        "credit": "GMTED2010 data courtesy of the U.S. Geological Survey",
    },
    "etopo1": {
        "name": "ETOPO1 (relieve mundial de 1 minuto de arco)",
        "provider": "Administración Nacional Oceánica y Atmosférica de EE. UU. (NOAA)",
        "licence": "Dominio público",
        "credit": "Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration",
    },
}


def utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def sha256_hex(body: bytes) -> str:
    return hashlib.sha256(body).hexdigest()


def read_json(path: Path) -> dict:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except ValueError as e:
        raise GuardError(f"{path} is not valid JSON: {e}") from e


def write_text(path: Path, text: str) -> None:
    """Write the whole file or nothing: the previous content stays until the new one is complete."""
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_name(path.name + ".part")
    part.write_text(text, encoding="utf-8", newline="\n")
    part.replace(path)


# ---------------------------------------------------------------- tiles and coverage

class Tile(NamedTuple):
    """Web Mercator XYZ tile. Paths and addresses come from here, never from text read in a file."""

    z: int
    x: int
    y: int

    @property
    def key(self) -> str:
        return f"{self.z}/{self.x}/{self.y}"

    @property
    def url(self) -> str:
        return TILE_URL.format(**self._asdict())

    @classmethod
    def parse(cls, key: str) -> Tile:
        if not re.fullmatch(r"[0-9]+/[0-9]+/[0-9]+", key):
            raise ValueError(f"{key!r} is not a z/x/y tile key")
        return cls(*map(int, key.split("/")))


def tile_at(lon: float, lat: float, z: int) -> Tile:
    """Tile that contains a point."""
    n = 2 ** z
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2
    return Tile(z, math.floor((lon + 180) / 360 * n), math.floor(y * n))


def tile_bounds(tile: Tile) -> tuple[float, float, float, float]:
    """West, south, east and north edges in degrees."""
    n = 2 ** tile.z
    north, south = (math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * y / n)))) for y in (tile.y, tile.y + 1))
    return tile.x / n * 360 - 180, south, (tile.x + 1) / n * 360 - 180, north


def tiles_touching(zone: shapely.Geometry, z: int) -> list[Tile]:
    """Tiles of one zoom level that intersect a lon/lat geometry."""
    west, south, east, north = zone.bounds
    first, last = tile_at(west, north, z), tile_at(east, south, z)
    tiles = [Tile(z, x, y) for x in range(first.x, last.x + 1) for y in range(first.y, last.y + 1)]
    return [t for t in tiles if zone.intersects(shapely.box(*tile_bounds(t)))]


def coverage(honduras: shapely.Geometry) -> list[Tile]:
    """Every tile of the package: fixed boxes up to z8, the country plus a margin at z9 and z10."""
    zones = {z: shapely.box(*bbox) for z, bbox in COVERAGE_BBOX.items()}
    zones |= {z: honduras.buffer(margin) for z, margin in COVERAGE_BUFFER_DEG.items()}
    return sorted(t for z, zone in zones.items() for t in tiles_touching(zone, z))


def honduras_tiles() -> list[Tile]:
    """Coverage for the Natural Earth polygon stored in data/original/boundaries."""
    return coverage(boundaries.load_regions()[0].geom)


# ---------------------------------------------------------------- guards and HTTPS client

def parse_sources(header: str | None) -> list[str]:
    """Image names of the sources header, e.g. ["srtm/N15W089.tif", "etopo1/ETOPO1_Bed_g.tif"]."""
    return [name.strip() for name in (header or "").split(",") if name.strip()]


def guard_sources(key: str, names: list[str]) -> None:
    """Every image of a tile must come from the allow-list; other datasets carry their own terms."""
    if not names:
        raise GuardError(f"tile {key}: the service lists no sources, so its licence cannot be established")
    other = [name for name in names if not name.startswith(tuple(f"{s}/" for s in SOURCES))]
    if other:
        raise GuardError(f"tile {key}: sources outside the allow-list {sorted(SOURCES)}: {other}")


def guard_total(total: int) -> None:
    if total > MAX_TOTAL_BYTES:
        raise GuardError(f"{total} bytes exceed the cap of {MAX_TOTAL_BYTES}: reduce COVERAGE_BUFFER_DEG")


class Response(NamedTuple):
    headers: dict[str, str]  # names in lower case
    body: bytes


Send = Callable[..., Response]


class ServiceError(RuntimeError):
    """The tile service did not answer, or not in the way the plan needs."""


def _headers(pairs: Iterable[tuple[str, str]]) -> dict[str, str]:
    """Header names in lower case. A repeated header keeps every value, joined by commas as HTTP defines."""
    out: dict[str, str] = {}
    for name, value in pairs:
        out[name.lower()] = f"{out[name.lower()]}, {value}" if name.lower() in out else value
    return out


def _open(method: str, url: str, max_bytes: int) -> Response:
    """One request and its answer, which must come from the address that was asked and state its size."""
    req = urllib.request.Request(url, method=method, headers={"User-Agent": config.USER_AGENT})
    with urllib.request.urlopen(req, timeout=TIMEOUT_S) as r:
        headers = _headers(r.headers.items())
        if r.url != url:
            raise ServiceError(f"{method} {url}: redirected to {r.url}")
        if not headers.get("content-length", "").isdecimal():
            raise ServiceError(f"{method} {url}: the answer has no usable Content-Length")
        body = r.read(max_bytes + 1) if method == "GET" else b""
    if method == "GET" and len(body) < min(int(headers["content-length"]), max_bytes + 1):
        raise ConnectionError("truncated body")
    return Response(headers, body)


def send_request(method: str, url: str, max_bytes: int = 0) -> Response:
    """One HTTPS request, with retries and backoff after network errors, truncated bodies and 429 or 5xx.

    At most ``max_bytes`` + 1 bytes of the body are read: enough to notice a file larger than planned.
    """
    last_err: Exception | None = None
    for attempt in range(RETRIES):
        if attempt:
            time.sleep(2 ** (attempt - 1))
        try:
            answer = _open(method, url, max_bytes)
            time.sleep(DELAY_S)
            return answer
        except urllib.error.HTTPError as e:
            if e.code not in RETRY_STATUS:
                raise ServiceError(f"{method} {url}: HTTP {e.code}") from e
            last_err = e
        except (OSError, http.client.HTTPException) as e:
            last_err = e
    raise ServiceError(f"{method} {url} failed after {RETRIES} attempts: {last_err}")


def _parallel(work: Callable[[object], dict], items: Iterable[object]) -> Iterator[dict]:
    """Results in order, with few connections at a time. The first error cancels the work not yet started."""
    pool = ThreadPoolExecutor(max_workers=MAX_CONNECTIONS)
    try:
        yield from pool.map(work, items)
    finally:
        pool.shutdown(cancel_futures=True)


# ---------------------------------------------------------------- plan and fetch

def plan(tiles: list[Tile], send: Send, log=print) -> dict:
    """Size, ETag, date and sources of every tile, without downloading any.

    Stops at a source that is not allowed and, after the sizes are shown, at a total above the cap.
    """
    def inspect(tile: Tile) -> dict:
        h = send("HEAD", tile.url).headers
        names = parse_sources(h.get(SOURCES_HEADER))
        guard_sources(tile.key, names)
        return {"tile": tile.key, "url": tile.url, "bytes": int(h["content-length"]), "etag": h.get("etag"),
                "last_modified": h.get("last-modified"), "sources": names}

    entries = list(_parallel(inspect, tiles))
    zooms = {}
    for z in sorted({t.z for t in tiles}):
        sizes = [e["bytes"] for t, e in zip(tiles, entries) if t.z == z]
        zooms[str(z)] = {"tiles": len(sizes), "bytes": sum(sizes)}
        log(f"z{z}: {len(sizes)} tiles, {sum(sizes) / 1e6:.2f} MB")
    images = Counter(name.partition("/")[0] for name in {n for e in entries for n in e["sources"]})
    total = sum(e["bytes"] for e in entries)
    log(f"total: {len(entries)} tiles, {total / 1e6:.2f} MB (cap {MAX_TOTAL_BYTES / 1e6:.0f} MB); "
        f"source images: {dict(images)}")
    guard_total(total)
    return {"service": TILE_URL, "checked_utc": utc_now(), "cap_bytes": MAX_TOTAL_BYTES, "total_bytes": total,
            "coverage": {"bbox": COVERAGE_BBOX, "honduras_buffer_deg": COVERAGE_BUFFER_DEG},
            "zooms": zooms, "source_images": dict(images), "tiles": entries}


def _original_path(original_dir: Path, tile: Tile) -> Path:
    return original_dir / "terrarium" / f"{tile.key}.png"


def _planned(doc: dict) -> dict[Tile, dict]:
    """Entries of a plan by tile. plan.json is a file that anything may have changed: its tile keys, sizes
    and sources are checked again, and no path or address is taken from its text."""
    entries: dict[Tile, dict] = {}
    try:
        for e in doc["tiles"]:
            if type(e["bytes"]) is not int or e["bytes"] <= 0:
                raise ValueError(f"size {e['bytes']!r} of tile {e['tile']!r}")
            tile = Tile.parse(e["tile"])
            guard_sources(tile.key, e["sources"])
            entries[tile] = e
    except (KeyError, TypeError, ValueError) as err:
        raise GuardError(f"the plan is not valid ({err}): run plan again") from err
    return entries


def read_fetch_log(original_dir: Path) -> dict[str, dict]:
    """Last download record of every URL. A line that is not a record stops the work: nothing is guessed."""
    path = original_dir / "fetch_log.jsonl"
    records: dict[str, dict] = {}
    for n, line in enumerate(path.read_text(encoding="utf-8").splitlines() if path.exists() else [], 1):
        try:
            record = json.loads(line)
            if not {"url", "sha256", "bytes", "sources"} <= record.keys():
                raise ValueError("fields missing")
            records[record["url"]] = record
        except (ValueError, AttributeError, TypeError) as e:
            raise GuardError(f"{path} line {n} is not a download record: remove it and run fetch again") from e
    return records


def _intact(path: Path, record: dict | None) -> bytes | None:
    """Content of a stored file if it still has the size and SHA-256 recorded at its download, else None."""
    if record is None or not path.is_file():
        return None
    body = path.read_bytes()
    return body if len(body) == record["bytes"] and sha256_hex(body) == record["sha256"] else None


def _download(tile: Tile, entry: dict, original_dir: Path, send: Send) -> dict:
    """Store one tile unchanged and return its log record. The answer must still match the plan."""
    r = send("GET", tile.url, entry["bytes"])
    names = parse_sources(r.headers.get(SOURCES_HEADER))
    guard_sources(tile.key, names)
    if r.headers.get("etag") != entry.get("etag") or len(r.body) != entry["bytes"]:
        raise FileChangedError(f"{tile.url}: the file changed since the plan; run plan again")
    path = _original_path(original_dir, tile)
    path.parent.mkdir(parents=True, exist_ok=True)
    part = path.with_suffix(".part")
    part.write_bytes(r.body)
    part.replace(path)
    return {"url": tile.url, "etag": r.headers.get("etag"), "last_modified": r.headers.get("last-modified"),
            "sha256": sha256_hex(r.body), "bytes": len(r.body), "retrieved_utc": utc_now(), "sources": names}


def fetch(doc: dict, original_dir: Path, send: Send, log=print) -> dict:
    """Download the tiles of a plan that are not stored intact, and log where each one came from.

    An intact original is never replaced, even if the service has a newer file.
    """
    entries = _planned(doc)
    guard_total(sum(e["bytes"] for e in entries.values()))
    records = read_fetch_log(original_dir)
    todo = [t for t in entries if _intact(_original_path(original_dir, t), records.get(t.url)) is None]
    kept = sorted(entries.keys() - set(todo))
    newer = [t.key for t in kept if records[t.url].get("etag") != entries[t].get("etag")]
    if newer:
        log(f"{len(newer)} stored tiles have a newer version at the service; the stored ones are kept: {newer}")
    original_dir.mkdir(parents=True, exist_ok=True)
    received = 0
    with open(original_dir / "fetch_log.jsonl", "a", encoding="utf-8", newline="\n") as f:
        for record in _parallel(lambda t: _download(t, entries[t], original_dir, send), todo):
            f.write(json.dumps(record, ensure_ascii=False) + "\n")
            f.flush()
            received += record["bytes"]
    log(f"downloaded {len(todo)} tiles ({received / 1e6:.2f} MB); {len(kept)} were already stored")
    return {"downloaded": len(todo), "bytes": received, "kept": len(kept)}


def load_originals(doc: dict, original_dir: Path) -> tuple[dict[Tile, bytes], dict[str, list[str]]]:
    """Bytes and sources of every planned tile. Each file must match its download record."""
    records = read_fetch_log(original_dir)
    bodies, sources = {}, {}
    for tile in _planned(doc):
        record = records.get(tile.url)
        body = _intact(_original_path(original_dir, tile), record)
        if body is None:
            raise GuardError(f"original tile {tile.key} is missing or differs from its download record: run fetch")
        guard_sources(tile.key, record["sources"])
        bodies[tile], sources[tile.key] = body, record["sources"]
    return bodies, sources
