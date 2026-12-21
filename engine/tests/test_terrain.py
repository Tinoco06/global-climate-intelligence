"""Terrain builder from plan to publication, against a synthetic tile service.

No network and no real elevations. Tile maths, guards and the HTTPS client are in test_terrain_source.py,
the PNG codec in test_terrain_png.py.
"""
import hashlib
import json
import os
import subprocess
from pathlib import Path

import numpy as np
import pytest

from gci_engine import terrain, terrain_source as source
from gci_engine.rangeio import FileChangedError
from gci_engine.terrain_png import decode_png, decode_terrarium, encode_png
from gci_engine.validate import GuardError

quiet = {"log": lambda *_: None}


# ---------------------------------------------------------------- synthetic service

HEADER = "srtm/N14W089.tif, etopo1/ETOPO1_Bed_g.tif"
PARENT = source.Tile(9, 129, 235)
CHILDREN = [source.Tile(10, x, y) for x in (258, 259) for y in (470, 471)]
SEA_TILE = source.Tile(10, 258, 471)
SIZE = terrain.TILE_SIZE


def source_png(elevation):
    """Terrarium tile with the 1/256 m fraction of the original service."""
    v = np.rint((elevation + 32768) * 256).astype(np.int64)
    return encode_png(np.stack([v >> 16, (v >> 8) & 255, v & 255], axis=-1).astype(np.uint8))


def synthetic_relief():
    """512 x 512 surface for the four z10 tiles: hills, noise, and sea over the whole south-west tile."""
    y, x = np.mgrid[0:2 * SIZE, 0:2 * SIZE]
    relief = 400 + 300 * np.sin(x / 40) * np.cos(y / 35) + np.random.default_rng(3).normal(0, 4, x.shape)
    relief[SIZE:, :SIZE + 14] = -30.5
    return np.rint(relief * 256) / 256


class FakeService:
    """Synthetic tiles behind the interface of the HTTPS client. Records every request."""

    def __init__(self, tiles, sources=HEADER):
        self.tiles, self.sources, self.calls = dict(tiles), sources, []

    def __call__(self, method, url, max_bytes=0):
        self.calls.append((method, url))
        body = self.tiles["/".join(url[:-len(".png")].split("/")[-3:])]
        headers = {"content-length": str(len(body)), "etag": f'"{hashlib.md5(body).hexdigest()}"',
                   "last-modified": "Sun, 12 Nov 2017 14:10:53 GMT"}
        if self.sources is not None:
            headers[source.SOURCES_HEADER] = self.sources
        return source.Response(headers, body[:max_bytes + 1] if method == "GET" else b"")

    def count(self, method):
        return sum(m == method for m, _ in self.calls)


@pytest.fixture(scope="module")
def relief():
    return synthetic_relief()


@pytest.fixture(scope="module")
def tiles_png(relief):
    out = {PARENT.key: source_png(relief.reshape(SIZE, 2, SIZE, 2).mean(axis=(1, 3)))}
    for t in CHILDREN:
        r, c = (t.y - 470) * SIZE, (t.x - 258) * SIZE
        out[t.key] = source_png(relief[r:r + SIZE, c:c + SIZE])
    return out


@pytest.fixture
def service(tiles_png):
    return FakeService(tiles_png)


@pytest.fixture
def stored(service, tmp_path):
    """Plan and originals on disk, as `plan` and `fetch` leave them."""
    doc = source.plan([PARENT, *CHILDREN], service, **quiet)
    source.fetch(doc, tmp_path / "original", service, **quiet)
    return doc, tmp_path / "original"


@pytest.fixture
def built(stored, tmp_path):
    doc, original = stored
    return terrain.build(doc, original, tmp_path / "processed", **quiet)


# ---------------------------------------------------------------- plan and fetch

def test_plan_records_size_etag_date_and_sources(service, tiles_png):
    doc = source.plan([PARENT, *CHILDREN], service, **quiet)
    assert service.count("HEAD") == 5 and service.count("GET") == 0
    assert doc["total_bytes"] == sum(len(b) for b in tiles_png.values())
    assert doc["zooms"]["10"] == {"tiles": 4, "bytes": sum(len(tiles_png[t.key]) for t in CHILDREN)}
    entry = doc["tiles"][0]
    assert entry["tile"] == PARENT.key and entry["bytes"] == len(tiles_png[PARENT.key])
    assert entry["url"].endswith("/terrarium/9/129/235.png")
    assert entry["sources"] == ["srtm/N14W089.tif", "etopo1/ETOPO1_Bed_g.tif"]
    assert entry["etag"] and entry["last_modified"]


@pytest.mark.parametrize("header", ["srtm/N14W089.tif, inegi/15A.tif", None])
def test_plan_aborts_on_a_source_outside_the_allow_list(tiles_png, header):
    with pytest.raises(GuardError):
        source.plan([PARENT], FakeService(tiles_png, sources=header), **quiet)


def test_fetch_stores_verbatim_files_and_skips_intact_ones(stored, service, tiles_png):
    doc, original = stored
    for key, body in tiles_png.items():
        assert (original / "terrarium" / f"{key}.png").read_bytes() == body
    lines = (original / "fetch_log.jsonl").read_text(encoding="utf-8").splitlines()
    records = [json.loads(line) for line in lines]
    assert len(records) == 5
    assert set(records[0]) == {"url", "etag", "last_modified", "sha256", "bytes", "retrieved_utc", "sources"}
    assert {r["sha256"] for r in records} == {hashlib.sha256(b).hexdigest() for b in tiles_png.values()}

    before = service.count("GET")
    again = source.fetch(doc, original, service, **quiet)
    assert service.count("GET") == before and again["downloaded"] == 0 and again["kept"] == 5

    good = tiles_png[PARENT.key]
    (original / "terrarium" / f"{PARENT.key}.png").write_bytes(good[:-1] + bytes([good[-1] ^ 1]))  # same size
    repaired = source.fetch(doc, original, service, **quiet)
    assert service.count("GET") == before + 1 and repaired["downloaded"] == 1
    assert (original / "terrarium" / f"{PARENT.key}.png").read_bytes() == tiles_png[PARENT.key]


def test_fetch_keeps_an_intact_original_when_the_service_has_a_newer_file(stored, service, tiles_png):
    doc, original = stored
    service.tiles[PARENT.key] = tiles_png[CHILDREN[0].key]
    said = []
    result = source.fetch(source.plan([PARENT, *CHILDREN], service, **quiet), original, service, log=said.append)
    assert result == {"downloaded": 0, "bytes": 0, "kept": 5}
    assert (original / "terrarium" / f"{PARENT.key}.png").read_bytes() == tiles_png[PARENT.key]
    assert "newer version" in said[0] and PARENT.key in said[0]


def test_fetch_refuses_a_plan_above_the_cap(service, tmp_path):
    doc = source.plan([PARENT], service, **quiet)
    heavy = {**doc, "total_bytes": 1, "tiles": [{**doc["tiles"][0], "bytes": source.MAX_TOTAL_BYTES + 1}]}
    with pytest.raises(GuardError, match="cap"):
        source.fetch(heavy, tmp_path, service, **quiet)
    assert service.count("GET") == 0


def test_fetch_checks_the_sources_again(service, tmp_path):
    doc = source.plan([PARENT], service, **quiet)
    edited = {**doc, "tiles": [{**doc["tiles"][0], "sources": ["inegi/15A.tif"]}]}
    with pytest.raises(GuardError):
        source.fetch(edited, tmp_path, service, **quiet)
    service.sources = "srtm/N14W089.tif, inegi/15A.tif"  # the answer to GET differs from the plan
    with pytest.raises(GuardError):
        source.fetch(doc, tmp_path, service, **quiet)
    assert not (tmp_path / "terrarium" / f"{PARENT.key}.png").exists()


@pytest.mark.parametrize("key", ["../../outside", "9/129", "9/129/235/1", "C:/x/y", "9/129/235\n", "\u0669/129/235"])
def test_fetch_takes_paths_and_addresses_only_from_valid_tiles(service, tmp_path, key):
    doc = source.plan([PARENT], service, **quiet)
    edited = {**doc, "tiles": [{**doc["tiles"][0], "tile": key}]}
    with pytest.raises(GuardError, match="z/x/y"):
        source.fetch(edited, tmp_path / "original", service, **quiet)
    other_host = {**doc, "tiles": [{**doc["tiles"][0], "url": "https://example.invalid/terrarium/9/129/235.png"}]}
    source.fetch(other_host, tmp_path / "original", service, **quiet)
    assert [url for method, url in service.calls if method == "GET"] == [doc["tiles"][0]["url"]]


@pytest.mark.parametrize("size", [-30_000_000, 0, float("nan"), "71652", True, None])
def test_fetch_refuses_a_plan_with_a_size_that_is_not_a_positive_whole_number(service, tmp_path, size):
    """A negative size would cancel real ones in the total, and the cap would let everything through."""
    doc = source.plan([PARENT, CHILDREN[0]], service, **quiet)
    edited = {**doc, "tiles": [doc["tiles"][0], {**doc["tiles"][1], "bytes": size}]}
    with pytest.raises(GuardError, match="plan"):
        source.fetch(edited, tmp_path, service, **quiet)
    assert service.count("GET") == 0


def test_a_damaged_download_log_is_reported_with_its_line(stored, service):
    doc, original = stored
    with open(original / "fetch_log.jsonl", "a", encoding="utf-8") as f:
        f.write('{"url": "https://s3.amaz')  # a run that was cut off while writing
    with pytest.raises(GuardError, match="fetch_log.jsonl line 6"):
        source.fetch(doc, original, service, **quiet)


@pytest.mark.parametrize("change", ["etag", "shorter", "longer"])
def test_fetch_stops_if_the_file_changed_since_the_plan(service, tmp_path, change):
    doc = source.plan([PARENT], service, **quiet)

    def changed(method, url, max_bytes=0):
        r = service(method, url, max_bytes)
        body = {"etag": r.body, "shorter": r.body[:-1], "longer": r.body + b"x"}[change]
        return source.Response({**r.headers, "etag": '"another"' if change == "etag" else r.headers["etag"]}, body)

    with pytest.raises(FileChangedError):
        source.fetch(doc, tmp_path, changed, **quiet)
    assert not (tmp_path / "terrarium" / f"{PARENT.key}.png").exists()


# ---------------------------------------------------------------- smoothing and sea

def test_kernel_is_a_normalised_gaussian():
    k = terrain.gaussian_kernel()
    expected = np.exp(-0.5 * (np.arange(-3, 4) / 0.7) ** 2)
    assert np.allclose(k / k.sum(), expected / expected.sum(), atol=1e-4)
    assert np.array_equal(k, k[::-1]) and np.array_equal(k, np.rint(k))


def test_smoothing_keeps_a_constant_field_exactly_beside_missing_tiles():
    valid = np.ones((60, 60), bool)
    valid[:25, 30:] = False  # missing neighbours above and to the right, with an inner corner
    out = terrain.smooth(np.where(valid, 123.25, -32768.0), valid)
    assert np.array_equal(out[valid], np.full(valid.sum(), 123.25))


def weighted_mean(elevation, valid, r, c):
    """Normalised Gaussian mean at one pixel, written out term by term."""
    k = terrain.gaussian_kernel()
    num = den = 0.0
    for i in range(-3, 4):
        for j in range(-3, 4):
            rr, cc = r + i, c + j
            if 0 <= rr < valid.shape[0] and 0 <= cc < valid.shape[1] and valid[rr, cc]:
                num += k[i + 3] * k[j + 3] * elevation[rr, cc]
                den += k[i + 3] * k[j + 3]
    return num / den


def test_smoothing_equals_the_definition_of_a_normalised_convolution():
    rng = np.random.default_rng(5)
    elevation, valid = rng.normal(500, 80, (20, 20)), np.ones((20, 20), bool)
    valid[:8, 11:] = False
    out = terrain.smooth(elevation, valid)
    for r, c in ((10, 10), (8, 12), (7, 10), (0, 0), (19, 5)):
        assert out[r, c] == pytest.approx(weighted_mean(elevation, valid, r, c), rel=1e-12)


def test_flat_sea_is_never_negative_and_the_coast_does_not_move():
    rng = np.random.default_rng(7)
    elevation, valid = rng.normal(0, 40, (64, 64)), rng.random((64, 64)) > 0.1
    out = terrain.shape_elevation(elevation, valid)
    assert out[valid].min() >= 0
    assert not out[valid & (elevation <= 0)].any()  # land does not spill over the sea
    assert out[valid & (elevation > 0)].max() > 10


def test_sea_is_levelled_before_smoothing_and_includes_pixels_at_zero():
    k = terrain.gaussian_kernel()
    coast = 100 * k[:4].sum() / k.sum()  # last land column: three of its seven neighbours are sea
    for sea_level in (-5000.0, 0.0):  # a deep trench must not pull the coast down, and 0 m is sea too
        elevation = np.full((9, 12), 100.0)
        elevation[:, 6:] = sea_level
        out = terrain.shape_elevation(elevation, np.ones(elevation.shape, bool))
        assert out[4, 5] == pytest.approx(coast) and not out[:, 6:].any()


def test_bathymetry_mode_keeps_the_sea_floor_and_the_sign_of_every_pixel():
    rng = np.random.default_rng(8)
    elevation, valid = rng.normal(0, 40, (64, 64)), np.ones((64, 64), bool)
    out = terrain.shape_elevation(elevation, valid, "bathymetry")
    assert out[elevation <= 0].max() <= 0 and out[elevation > 0].min() >= 0
    assert out.min() < -10
    with pytest.raises(ValueError):
        terrain.shape_elevation(elevation, valid, "deep")


# ---------------------------------------------------------------- build

def published_elevation(root, tile):
    return decode_terrarium(decode_png((root / f"{tile.key}.png").read_bytes()))


def test_build_omits_tiles_that_are_only_sea(built):
    index = json.loads((built / "index.json").read_text(encoding="utf-8"))
    assert SEA_TILE.key not in index["tiles"] and not (built / f"{SEA_TILE.key}.png").exists()
    assert set(index["tiles"]) == {PARENT.key, *(t.key for t in CHILDREN)} - {SEA_TILE.key}


def test_index_describes_the_package(built):
    index = json.loads((built / "index.json").read_text(encoding="utf-8"))
    assert set(index) == {"schema_version", "terrain_id", "created_utc", "encoding", "tile_size", "min_zoom",
                          "max_zoom", "bounds", "sea", "vertical", "official", "note", "service", "sources", "tiles"}
    assert index["schema_version"] == "1.0.0" and index["terrain_id"] == built.name
    hashes = sorted(t["sha256"] for t in index["tiles"].values())
    assert built.name == "hnd-dem-" + hashlib.sha256("\n".join(hashes).encode()).hexdigest()[:10]
    assert (index["encoding"], index["tile_size"], index["min_zoom"], index["max_zoom"]) == ("terrarium", 256, 9, 10)
    assert index["bounds"] == [-97, 6.5, -75.5, 23]
    assert index["sea"] == "flat" and index["official"] is False
    assert index["vertical"] == {"units": "m", "quantization_m": 1, "smoothing": "gaussian sigma 0.7 px"}
    assert "contexto geográfico" in index["note"] and "no es un dato climático" in index["note"]
    assert set(index["service"]) == {"name", "url", "attribution_url"}
    assert [(s["id"], s["tiles"]) for s in index["sources"]] == [("srtm", 4), ("etopo1", 4)]  # gmted not used here
    assert all(set(s) == {"id", "name", "provider", "licence", "credit", "tiles"} for s in index["sources"])
    for key, meta in index["tiles"].items():
        body = (built / f"{key}.png").read_bytes()
        assert meta == {"sha256": hashlib.sha256(body).hexdigest(), "bytes": len(body)}


def test_tiles_are_seamless_whole_metres_with_a_flat_sea(built, relief):
    """Neighbouring tiles must equal one pass over the joined surface: no tile edge is visible."""
    expected = np.rint(terrain.shape_elevation(relief, np.ones(relief.shape, bool)))
    for t in CHILDREN:
        r, c = (t.y - 470) * SIZE, (t.x - 258) * SIZE
        block = expected[r:r + SIZE, c:c + SIZE]
        if t == SEA_TILE:
            assert not block.any()
        else:
            assert np.array_equal(published_elevation(built, t), block)


def test_a_tile_beside_a_missing_one_is_smoothed_without_it(tiles_png, relief):
    """Checked against the sum written out term by term, not against the code of the builder."""
    gap = source.Tile(10, 259, 471)
    files = terrain.build_level({t: tiles_png[t.key] for t in CHILDREN if t != gap}, "flat")
    assert gap.key not in files
    valid = np.ones(relief.shape, bool)
    valid[SIZE:, SIZE:] = False
    level = np.where(relief <= 0, 0, relief)
    got = decode_terrarium(decode_png(files["10/259/470"]))  # the tile north of the gap, all land
    for r, c in ((SIZE - 1, SIZE), (SIZE - 1, SIZE + 40), (SIZE - 2, 2 * SIZE - 1), (0, SIZE + 100), (120, SIZE + 3)):
        assert abs(got[r, c - SIZE] - weighted_mean(level, valid, r, c)) <= 0.5 + 1e-9


def test_build_stops_if_no_tile_has_anything_but_sea_level(service, tmp_path):
    doc = source.plan([SEA_TILE], service, **quiet)
    source.fetch(doc, tmp_path / "original", service, **quiet)
    with pytest.raises(GuardError, match="sea level"):
        terrain.build(doc, tmp_path / "original", tmp_path / "processed", **quiet)
    assert not (tmp_path / "processed").exists()


def test_build_is_deterministic_and_leaves_the_originals_untouched(stored, built, tmp_path, tiles_png):
    doc, original = stored
    again = terrain.build(doc, original, tmp_path / "other", **quiet)
    assert again.name == built.name
    for key, body in tiles_png.items():
        assert (original / "terrarium" / f"{key}.png").read_bytes() == body


def test_build_refuses_damaged_or_missing_originals(stored, tmp_path):
    doc, original = stored
    path = original / "terrarium" / f"{PARENT.key}.png"
    path.write_bytes(path.read_bytes()[:-1])
    with pytest.raises(GuardError, match=PARENT.key):
        terrain.build(doc, original, tmp_path / "processed", **quiet)
    path.unlink()
    with pytest.raises(GuardError, match=PARENT.key):
        terrain.build(doc, original, tmp_path / "processed", **quiet)


def test_latest_build_is_the_most_recent_complete_one(stored, tmp_path):
    doc, original = stored
    processed = tmp_path / "processed"
    with pytest.raises(GuardError, match="run build"):
        terrain.latest_build(processed)
    first = terrain.build(doc, original, processed, **quiet)
    second = terrain.build(doc, original, processed, "bathymetry", **quiet)
    (processed / "hnd-dem-unfinished").mkdir()  # no index.json: not a complete build
    assert first != second and terrain.latest_build(processed) == second


def test_build_rejects_a_file_that_is_not_a_terrain_tile():
    void = np.zeros((SIZE, SIZE, 3), np.uint8)  # decodes to -32768 m
    with pytest.raises(GuardError, match="range"):
        terrain.read_tile(PARENT, encode_png(void))
    with pytest.raises(GuardError, match=PARENT.key):
        terrain.read_tile(PARENT, b"<html>not a tile</html>")
    large = bytearray(encode_png(np.zeros((2 * SIZE, 2 * SIZE, 3), np.uint8)))
    large[large.index(b"IDAT") + 5] ^= 0x01  # damaged image data: the size must be refused before it is read
    with pytest.raises(GuardError, match="512 x 512"):
        terrain.read_tile(PARENT, bytes(large))


# ---------------------------------------------------------------- publish and verify

@pytest.fixture
def web_dir(tmp_path, monkeypatch):
    """A stand-in for <repo>/web/public/terrain."""
    target = tmp_path / "repo" / "web" / "public" / "terrain"
    target.parent.mkdir(parents=True)
    monkeypatch.setattr(terrain, "WEB_TERRAIN_DIR", target)
    return target


def test_publish_copies_the_build_and_verify_detects_tampering(built, web_dir):
    assert terrain.publish(built, **quiet) == web_dir
    index = terrain.verify(web_dir)
    assert index["terrain_id"] == built.name
    assert [p.name for p in web_dir.parent.iterdir()] == ["terrain"]  # no temporary folder is left

    victim = web_dir / f"{PARENT.key}.png"
    good = victim.read_bytes()
    victim.write_bytes(good[:-1] + bytes([good[-1] ^ 1]))
    with pytest.raises(GuardError, match="checksum"):
        terrain.verify(web_dir)
    victim.unlink()
    with pytest.raises(GuardError, match="missing"):
        terrain.verify(web_dir)
    victim.write_bytes(good)
    (web_dir / "10" / "1.png").write_bytes(good)
    with pytest.raises(GuardError, match="not listed"):
        terrain.verify(web_dir)


def test_verify_rejects_an_identifier_that_does_not_match_the_tiles(built):
    path = built / "index.json"
    path.write_text(path.read_text(encoding="utf-8").replace(built.name, "hnd-dem-0000000000"), encoding="utf-8")
    with pytest.raises(GuardError, match="terrain_id"):
        terrain.verify(built)


@pytest.mark.parametrize("sources", [[{"id": "srtm", "tiles": 4}, {"id": "inegi", "tiles": 1}], []])
def test_verify_rejects_an_index_whose_sources_are_not_all_on_the_allow_list(built, sources):
    path = built / "index.json"
    index = json.loads(path.read_text(encoding="utf-8"))
    path.write_text(json.dumps({**index, "sources": sources}), encoding="utf-8")
    with pytest.raises(GuardError, match="allow-list"):
        terrain.verify(built)


def test_publish_replaces_the_previous_copy(built, web_dir):
    (web_dir / "10" / "1").mkdir(parents=True)
    (web_dir / "10" / "1" / "1.png").write_bytes(b"old tile")
    terrain.publish(built, **quiet)
    assert not (web_dir / "10" / "1").exists()
    assert terrain.verify(web_dir)["terrain_id"] == built.name
    assert [p.name for p in web_dir.parent.iterdir()] == ["terrain"]


def test_publish_works_while_a_file_watcher_holds_the_folders(built, web_dir, monkeypatch):
    """Windows denies renaming a folder while a program, such as the dev server, has a subfolder open."""
    monkeypatch.setattr(terrain.time, "sleep", lambda *_: None)
    terrain.publish(built, **quiet)
    folders = [web_dir, *(p for p in web_dir.rglob("*") if p.is_dir())]
    handles = [os.scandir(p) for p in folders]
    try:
        for h in handles:
            next(h)  # the folder stays open until close()
        terrain.publish(built, **quiet)
    finally:
        for h in handles:
            h.close()
    assert terrain.verify(web_dir)["terrain_id"] == built.name


def test_publish_restores_the_previous_copy_if_a_move_fails(built, web_dir, monkeypatch):
    old = web_dir / "10" / "1" / "1.png"
    old.parent.mkdir(parents=True)
    old.write_bytes(b"old tile")
    (web_dir / "index.json").write_text("old index", encoding="utf-8")
    real = terrain._move

    def move(src: Path, dst: Path):
        if dst == web_dir / "index.json" and "staging" in str(src):  # the very last file
            raise PermissionError("locked")
        real(src, dst)

    monkeypatch.setattr(terrain, "_move", move)
    with pytest.raises(PermissionError):
        terrain.publish(built, **quiet)
    files = {p.relative_to(web_dir).as_posix(): p.read_bytes() for p in web_dir.rglob("*") if p.is_file()}
    assert files == {"10/1/1.png": b"old tile", "index.json": b"old index"}
    assert [p.name for p in web_dir.parent.iterdir()] == ["terrain"]


def test_publish_puts_back_what_it_can_and_says_where_the_rest_is(built, web_dir, monkeypatch):
    old = web_dir / "10" / "1"
    old.mkdir(parents=True)
    for name in ("a.png", "b.png"):
        (old / name).write_bytes(b"old tile")
    real = terrain._move

    def move(src: Path, dst: Path):
        if dst in (web_dir / "index.json", old / "a.png"):  # the last new file, then one old file on its way back
            raise PermissionError("locked")
        real(src, dst)

    monkeypatch.setattr(terrain, "_move", move)
    with pytest.raises(GuardError, match="could not be put back.*terrain-previous-"):
        terrain.publish(built, **quiet)
    kept = [p for p in web_dir.parent.iterdir() if p.name != "terrain"]
    assert len(kept) == 1 and (kept[0] / "10" / "1" / "a.png").read_bytes() == b"old tile"
    assert {p.relative_to(web_dir).as_posix() for p in web_dir.rglob("*") if p.is_file()} == {"10/1/b.png"}


def test_an_empty_folder_that_cannot_be_deleted_does_not_stop_publish(built, web_dir, monkeypatch):
    old = web_dir / "10" / "1"
    old.mkdir(parents=True)
    (old / "1.png").write_bytes(b"old tile")
    real, said = Path.rmdir, []

    def rmdir(self):
        if self == old:
            raise PermissionError("in use")
        real(self)

    monkeypatch.setattr(Path, "rmdir", rmdir)
    monkeypatch.setattr(terrain.time, "sleep", lambda *_: None)
    terrain.publish(built, log=said.append)
    assert terrain.verify(web_dir)["terrain_id"] == built.name and old.is_dir()
    assert "not deleted" in said[0] and str(old) in said[0]


def test_a_temporary_folder_that_cannot_be_deleted_does_not_stop_publish(built, web_dir, monkeypatch):
    terrain.publish(built, **quiet)
    real, said = terrain.shutil.rmtree, []

    def rmtree(path, *args, **kwargs):
        if Path(path).name.startswith("terrain-previous-"):
            raise PermissionError("in use")
        real(path, *args, **kwargs)

    monkeypatch.setattr(terrain.shutil, "rmtree", rmtree)
    monkeypatch.setattr(terrain.time, "sleep", lambda *_: None)
    terrain.publish(built, log=said.append)
    assert terrain.verify(web_dir)["terrain_id"] == built.name and "terrain-previous-" in said[0]
    monkeypatch.setattr(terrain.shutil, "rmtree", real)
    terrain.publish(built, **quiet)  # the next run clears what the last one had to leave
    assert [p.name for p in web_dir.parent.iterdir()] == ["terrain"]


@pytest.fixture
def link_folder():
    """Make folder links that need no special rights (junctions on Windows) and take them away afterwards."""
    made = []

    def make(link: Path, target: Path) -> None:
        if os.name == "nt":
            subprocess.run(["cmd", "/c", "mklink", "/J", str(link), str(target)], check=True, capture_output=True)
        else:
            os.symlink(target, link, target_is_directory=True)
        made.append(link)

    yield make
    for link in made:
        if os.path.lexists(link):
            os.rmdir(link) if os.name == "nt" else os.unlink(link)


@pytest.fixture
def outside(tmp_path):
    """A folder that is not part of web/public/terrain, with a file that must survive."""
    folder = tmp_path / "elsewhere" / "web" / "public" / "terrain"  # the same last three names
    folder.mkdir(parents=True)
    (folder / "keep.txt").write_text("keep", encoding="utf-8")
    return folder


def test_publish_and_verify_refuse_a_link_inside_the_published_copy(built, web_dir, outside, link_folder, monkeypatch):
    """Files reached through a link belong to another place: they must not be moved or deleted."""
    terrain.publish(built, **quiet)
    link_folder(web_dir / "10" / "linked", outside)
    copied = []
    monkeypatch.setattr(terrain.shutil, "copytree", lambda *a, **k: copied.append(a))
    for action in (lambda: terrain.publish(built, **quiet), lambda: terrain.verify(web_dir)):
        with pytest.raises(GuardError, match="link"):
            action()
    assert not copied  # publish stopped before writing anything
    assert [p.name for p in outside.iterdir()] == ["keep.txt"]
    assert [p.name for p in web_dir.parent.iterdir()] == ["terrain"]


@pytest.mark.parametrize("level", [0, 1])  # the link is web/public/terrain itself, or web/public
def test_publish_refuses_a_target_reached_through_a_link(built, web_dir, outside, link_folder, level):
    link = [web_dir, web_dir.parent][level]
    if link.exists():
        link.rmdir()
    link_folder(link, [outside, outside.parent][level])
    with pytest.raises(GuardError, match="link"):
        terrain.publish(built, **quiet)
    assert [p.name for p in outside.iterdir()] == ["keep.txt"]


def test_publish_leaves_a_leftover_name_that_is_a_link(built, web_dir, outside, link_folder):
    leftover = web_dir.parent / "terrain-previous-0a1b2c3d.tmp"
    link_folder(leftover, outside)
    terrain.publish(built, **quiet)
    assert terrain.verify(web_dir)["terrain_id"] == built.name
    assert [p.name for p in outside.iterdir()] == ["keep.txt"] and os.path.lexists(leftover)
    with pytest.raises(GuardError):
        terrain._remove_temporary(leftover)


def test_publish_clears_its_own_leftovers_and_nothing_else(built, web_dir):
    public = web_dir.parent
    for name in ("terrain-previous-0a1b2c3d.tmp", "terrain-notes.tmp", "data"):
        (public / name).mkdir()
        (public / name / "file.txt").write_text("x", encoding="utf-8")
    terrain.publish(built, **quiet)
    assert sorted(p.name for p in public.iterdir()) == ["data", "terrain", "terrain-notes.tmp"]
    for folder in (public / "data", web_dir, public / "terrain-notes.tmp", built / "terrain-staging-0a1b2c3d.tmp"):
        with pytest.raises(GuardError):
            terrain._remove_temporary(folder)


@pytest.mark.parametrize("rel", ["web/public/data", "web/public", "web/public/terrain/10", "web/public/terrain2",
                                 "data/original/terrain", ".", "../other/web/public/terrain"])
def test_publish_refuses_any_other_target(built, web_dir, rel):
    target = web_dir.parents[2] / rel
    target.mkdir(parents=True, exist_ok=True)
    keep = target / "keep.txt"
    keep.write_text("keep", encoding="utf-8")
    with pytest.raises(GuardError):
        terrain.publish(built, target, **quiet)
    assert keep.read_text(encoding="utf-8") == "keep"


def test_target_guard_does_not_depend_on_the_configured_folder_alone(built, tmp_path, monkeypatch):
    precious = tmp_path / "precious"
    precious.mkdir()
    (precious / "keep.txt").write_text("keep", encoding="utf-8")
    monkeypatch.setattr(terrain, "WEB_TERRAIN_DIR", precious)  # a wrong constant must not be enough
    with pytest.raises(GuardError):
        terrain.publish(built, **quiet)
    assert (precious / "keep.txt").exists()


def test_publish_refuses_a_damaged_build(built, web_dir):
    (built / f"{PARENT.key}.png").write_bytes(b"damaged")
    with pytest.raises(GuardError):
        terrain.publish(built, **quiet)
    assert not web_dir.exists()


# ---------------------------------------------------------------- command line

def test_command_line_runs_the_five_steps(service, web_dir, tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(terrain, "ORIGINAL_DIR", tmp_path / "original")
    monkeypatch.setattr(terrain, "PROCESSED_DIR", tmp_path / "processed")
    monkeypatch.setattr(source, "send_request", service)
    monkeypatch.setattr(source, "honduras_tiles", lambda: [PARENT, *CHILDREN])
    assert terrain.main(["fetch"]) == 2  # there is no plan yet
    for step in ("plan", "fetch", "build", "publish", "verify"):
        assert terrain.main([step]) == 0, step
    assert "OK" in capsys.readouterr().out
    assert terrain.verify(web_dir)["sea"] == "flat"
    (web_dir / f"{PARENT.key}.png").write_bytes(b"damaged")
    assert terrain.main(["verify"]) == 2


def test_command_line_stops_at_the_cap_and_keeps_the_previous_plan(service, tmp_path, monkeypatch):
    monkeypatch.setattr(terrain, "ORIGINAL_DIR", tmp_path / "original")
    monkeypatch.setattr(source, "send_request", service)
    monkeypatch.setattr(source, "honduras_tiles", lambda: [PARENT])
    assert terrain.main(["plan"]) == 0
    before = (tmp_path / "original" / "plan.json").read_bytes()
    monkeypatch.setattr(source, "MAX_TOTAL_BYTES", 10)
    assert terrain.main(["plan"]) == 2
    assert (tmp_path / "original" / "plan.json").read_bytes() == before and b"\r" not in before
    assert [p.name for p in (tmp_path / "original").iterdir()] == ["plan.json"]
    assert terrain.main(["fetch"]) == 2
    assert service.count("GET") == 0


def test_command_line_reports_a_failed_request_and_a_damaged_file_in_one_line(tmp_path, monkeypatch, capsys):
    def down(method, url, max_bytes=0):
        raise source.ServiceError(f"{method} {url} failed after 4 attempts: timed out")

    monkeypatch.setattr(terrain, "ORIGINAL_DIR", tmp_path)
    monkeypatch.setattr(source, "send_request", down)
    monkeypatch.setattr(source, "honduras_tiles", lambda: [PARENT])
    assert terrain.main(["plan"]) == 2
    assert "stopped: HEAD" in capsys.readouterr().err and not (tmp_path / "plan.json").exists()
    (tmp_path / "plan.json").write_text("{ cut off", encoding="utf-8")
    assert terrain.main(["fetch"]) == 2
    assert "plan.json is not valid JSON" in capsys.readouterr().err
