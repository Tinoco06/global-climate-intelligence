"""Contour lines of a published terrain package: tiles checked against index.json, contours.json, its entry.

A synthetic cone across four z8 tiles and a ramp at z7 stand in for the relief: no network and no real
elevations. The tracing itself is tested in test_contours.py.
"""
import hashlib
import json
import re

import numpy as np
import pytest

from gci_engine import contours, terrain, terrain_contours as tc, terrain_source as source
from gci_engine.terrain_png import encode_png, encode_terrarium
from gci_engine.validate import GuardError

quiet = {"log": lambda *_: None}
SIZE = terrain.TILE_SIZE
BLOCK = [source.Tile(8, x, y) for y in (116, 117) for x in (66, 67)]  # over Honduras
RAMP = source.Tile(7, 33, 58)  # the same place at z7
SUMMIT = (67 * SIZE, 117 * SIZE)  # global pixels at z8: the corner that the four tiles share
TOP_M, FALL_M_PER_PX = 3000, 12


def surface(tile, f):
    """Whole metres of f on the pixel centres of a tile (global pixels of its zoom), flat sea below 0 m."""
    y, x = np.mgrid[0:SIZE, 0:SIZE] + 0.5
    return np.maximum(np.rint(f(tile.x * SIZE + x, tile.y * SIZE + y)), 0)


def cone(x, y):
    return TOP_M - FALL_M_PER_PX * np.hypot(x - SUMMIT[0], y - SUMMIT[1])


def ramp(x, y):
    return (x - RAMP.x * SIZE) * 10  # 5 m in the first column, rising 10 m per pixel to the east


def write_package(root, files):
    """A terrain package as `publish` leaves it: the tiles and their index."""
    index = terrain.make_index(files, {key: ["srtm/N15W087.tif"] for key in files}, "flat")
    for key, body in files.items():
        path = root / f"{key}.png"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(body)
    text = json.dumps(index, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n"
    (root / "index.json").write_bytes(text.encode("utf-8"))
    terrain.verify(root)


def cone_files(tiles=BLOCK):
    return {t.key: encode_png(encode_terrarium(surface(t, cone))) for t in tiles}


@pytest.fixture
def package(tmp_path, monkeypatch):
    """<repo>/web/public/terrain with the cone at z8 and the ramp at z7."""
    root = tmp_path / "repo" / "web" / "public" / "terrain"
    write_package(root, cone_files() | {RAMP.key: encode_png(encode_terrarium(surface(RAMP, ramp)))})
    monkeypatch.setattr(terrain, "WEB_TERRAIN_DIR", root)
    return root


def read_index(root):
    return json.loads((root / "index.json").read_text(encoding="utf-8"))


def features(root):
    doc = json.loads((root / "contours.json").read_text(encoding="utf-8"))
    assert doc["type"] == "FeatureCollection"
    return doc["features"]


def positions(feature):
    assert feature["type"] == "Feature" and feature["geometry"]["type"] == "LineString"
    return np.array(feature["geometry"]["coordinates"])


def is_closed(feature):
    line = feature["geometry"]["coordinates"]
    return line[0] == line[-1]


def grid_with(elevation, valid=None):
    """A grid on the pixels of BLOCK[0], without files."""
    mask = np.ones(elevation.shape, bool) if valid is None else valid
    return tc.Grid(8, BLOCK[0].x * SIZE, BLOCK[0].y * SIZE, elevation, mask)


# ---------------------------------------------------------------- contours.json and its entry

def test_contours_json_and_its_entry_are_written_beside_the_tiles(package):
    before = read_index(package)
    entry = tc.write_contours(package, **quiet)
    after = read_index(package)
    body = (package / "contours.json").read_bytes()
    assert after.pop("contours") == entry == {
        "file": "contours.json", "sha256": hashlib.sha256(body).hexdigest(), "bytes": len(body),
        "interval_m": 250, "major_interval_m": 1000, "source_zoom": 8, "note": tc.NOTE}
    assert after == before  # nothing else in the index changes
    assert terrain.verify(package)["contours"] == entry
    assert {p.name for p in package.iterdir()} == {"7", "8", "index.json", "contours.json"}  # no .part left


def test_the_index_keeps_its_bytes_and_only_gains_the_entry_at_the_end(package):
    old = (package / "index.json").read_bytes()
    tc.write_contours(package, **quiet)
    new = (package / "index.json").read_bytes()
    assert new.startswith(old.removesuffix(b"}\n") + b',"contours":{"file":"contours.json",')
    assert new.endswith(b"}}\n") and b"\r" not in new


def test_the_note_says_what_the_lines_are_and_what_they_are_not():
    for words in ("suavizada", "aproximadas", "solo contexto geográfico", "navegación", "mediciones"):
        assert words in tc.NOTE
    assert "\n" not in tc.NOTE


def test_the_cone_gives_one_closed_ring_per_level_across_the_tile_seams(package):
    tc.write_contours(package, **quiet)
    found = features(package)
    assert [f["properties"] for f in found] == [
        {"elevation_m": level, "major": level in (1000, 2000)} for level in range(250, 2751, 250)]
    for f in found:
        line = positions(f)
        assert is_closed(f) and len(line) >= 8
        x, y = contours.lonlat_to_pixel(line[:, 0], line[:, 1], 8)
        radius = np.hypot(x - SUMMIT[0], y - SUMMIT[1])
        assert np.allclose(radius, (TOP_M - f["properties"]["elevation_m"]) / FALL_M_PER_PX, atol=0.1)


def test_positions_have_five_decimals_at_most(package):
    tc.write_contours(package, **quiet)
    text = (package / "contours.json").read_text(encoding="utf-8")
    decimals = [len(d) for d in re.findall(r"\d\.(\d+)", text)]
    assert decimals and max(decimals) <= 5 and "e-" not in text


def test_a_second_run_gives_the_same_files(package):
    tc.write_contours(package, **quiet)
    first = [(package / name).read_bytes() for name in ("contours.json", "index.json")]
    tc.write_contours(package, **quiet)
    assert [(package / name).read_bytes() for name in ("contours.json", "index.json")] == first


def test_another_zoom_traces_only_its_own_tiles(package):
    entry = tc.write_contours(package, zoom=7, **quiet)
    assert entry["source_zoom"] == 7
    found = features(package)
    assert [f["properties"]["elevation_m"] for f in found] == list(range(250, 2501, 250))
    for f in found:
        line = positions(f)
        x, _ = contours.lonlat_to_pixel(line[:, 0], line[:, 1], 7)
        assert len(line) == 2 and line[0, 1] > line[1, 1]  # straight, running south with the slope on its left
        assert np.allclose(x, RAMP.x * SIZE + f["properties"]["elevation_m"] / 10, rtol=0, atol=0.01)


# ---------------------------------------------------------------- clip box, missing tiles, sea, short lines

def test_a_smaller_box_cuts_the_lines_at_its_edges(package):
    west, south, east, north = source.tile_bounds(BLOCK[0])  # the north-west tile only
    tc.write_contours(package, bbox=(west, south, east, north), **quiet)
    found = features(package)
    assert len(found) == 11 and not any(map(is_closed, found))
    for f in found:
        lon, lat = positions(f).T
        assert lon.min() >= west and lon.max() <= east and lat.min() >= south and lat.max() <= north


def test_lines_stop_at_the_edge_of_a_tile_that_was_not_published(tmp_path):
    root = tmp_path / "terrain"
    write_package(root, cone_files(BLOCK[:3]))  # the south-east tile is missing
    tc.write_contours(root, **quiet)
    found = features(root)
    assert len(found) == 11 and not any(map(is_closed, found))
    west, _, _, north = source.tile_bounds(BLOCK[3])
    for f in found:
        lon, lat = positions(f).T
        assert not np.any((lon > west) & (lat < north))


def test_sea_is_below_every_level_and_its_depth_never_moves_a_line():
    x = np.mgrid[0:12, 0:30][1].astype(float)
    cliff = np.where(x < 15, -400.0, 300.0)  # deep sea, then a cliff of 300 m
    [feature] = tc.collection(grid_with(cliff), levels=(250,))["features"]
    lon, _ = positions(feature).T
    px, _ = contours.lonlat_to_pixel(lon, lon * 0, 8)
    assert np.allclose(px, BLOCK[0].x * SIZE + 14 + 250 / 300 + 0.5, rtol=0, atol=0.01)  # sea taken as 0 m
    with pytest.raises(ValueError, match="above sea level"):
        tc.collection(grid_with(cliff), levels=(0, 250))


def test_lines_shorter_than_a_few_pixels_are_dropped():
    y, x = np.mgrid[0:40, 0:40].astype(float)
    small = 310 - 100 * np.hypot(x - 10.3, y - 10.4)  # its ring of 250 m is under 2 px long
    large = 400 - 20 * np.hypot(x - 30.3, y - 30.4)  # its ring of 250 m is 47 px long
    [feature] = tc.collection(grid_with(np.maximum(np.maximum(small, large), 0)), levels=(250,))["features"]
    lon, lat = positions(feature).T
    px, py = contours.lonlat_to_pixel(lon, lat, 8)
    centre = (BLOCK[0].x * SIZE + 30.8, BLOCK[0].y * SIZE + 30.9)  # a node stands for the centre of its pixel
    assert np.allclose(np.hypot(px - centre[0], py - centre[1]), 7.5, rtol=0, atol=0.1)


# ---------------------------------------------------------------- checks before and after

@pytest.mark.parametrize("damage, error", [
    ("another valid tile", "checksum mismatch: 8/67/116"),  # decodes fine: only the checksum can tell
    ("one byte flipped", "checksum mismatch: 8/67/116"),
    ("removed", "tile 8/67/116 is listed in index.json but missing"),
])
def test_a_tile_that_does_not_match_the_index_stops_the_work_before_anything_is_written(package, damage, error):
    before = (package / "index.json").read_bytes()
    victim = package / f"{BLOCK[1].key}.png"
    body = victim.read_bytes()
    if damage == "another valid tile":
        victim.write_bytes(encode_png(encode_terrarium(np.full((SIZE, SIZE), 900.0))))
    elif damage == "one byte flipped":
        victim.write_bytes(body[:-1] + bytes([body[-1] ^ 1]))
    else:
        victim.unlink()
    with pytest.raises(GuardError, match=error):
        tc.write_contours(package, **quiet)
    assert (package / "index.json").read_bytes() == before and not (package / "contours.json").exists()


@pytest.mark.parametrize("options", [{"zoom": 9}, {"bbox": (-80, 5, -79, 6)}])
def test_no_tile_at_that_zoom_inside_the_box_is_an_error(package, options):
    with pytest.raises(GuardError, match="no terrain tile"):
        tc.write_contours(package, **options, **quiet)
    assert not (package / "contours.json").exists()


def test_an_index_of_another_kind_is_refused(package):
    index = read_index(package)
    (package / "index.json").write_text(json.dumps({**index, "encoding": "mapbox"}), encoding="utf-8")
    with pytest.raises(GuardError, match="terrarium"):
        tc.write_contours(package, **quiet)


def test_verify_checks_the_contours_file_against_its_entry(package):
    tc.write_contours(package, **quiet)
    path = package / "contours.json"
    path.write_bytes(path.read_bytes().replace(b'"elevation_m":250', b'"elevation_m":260', 1))
    with pytest.raises(GuardError, match="checksum mismatch: contours.json"):
        terrain.verify(package)
    path.unlink()
    with pytest.raises(GuardError, match="missing"):
        terrain.verify(package)


def test_verify_refuses_a_contours_file_that_the_index_does_not_list(package):
    (package / "contours.json").write_text('{"type":"FeatureCollection","features":[]}', encoding="utf-8")
    with pytest.raises(GuardError, match="not listed"):
        terrain.verify(package)


@pytest.mark.parametrize("change", [
    {"file": "../contours.json"}, {"file": "8/66/116.png"}, {"file": "index.json"}, {"file": "Contours.JSON"},
    {"file": None}, {"bytes": -1}, {"bytes": "12"}, {"bytes": True}, {"sha256": "abc"}, None])
def test_verify_refuses_a_contours_entry_that_is_not_a_plain_file_with_a_checksum(package, change):
    tc.write_contours(package, **quiet)
    index = read_index(package)
    index["contours"] = None if change is None else {**index["contours"], **change}
    (package / "index.json").write_text(json.dumps(index), encoding="utf-8")
    with pytest.raises(GuardError, match="contours entry"):
        terrain.verify(package)


def test_publishing_the_terrain_again_drops_the_contours_until_they_are_traced_again(package, tmp_path):
    tc.write_contours(package, **quiet)
    build = tmp_path / "processed" / "hnd-dem-build"
    write_package(build, cone_files())
    terrain.publish(build, **quiet)
    assert not (package / "contours.json").exists() and "contours" not in terrain.verify(package)
    tc.write_contours(package, **quiet)
    assert terrain.verify(package)["contours"]["source_zoom"] == 8


# ---------------------------------------------------------------- command line

def test_command_line_traces_the_published_package(package, capsys):
    assert terrain.main(["contours"]) == 0
    assert "11 lines" in capsys.readouterr().out
    assert read_index(package)["contours"]["source_zoom"] == 8
    assert terrain.main(["verify"]) == 0
    assert terrain.main(["contours", "--zoom", "7", "--tolerance", "0.25"]) == 0
    assert read_index(package)["contours"]["source_zoom"] == 7
    assert terrain.main(["contours", "--zoom", "9"]) == 2
    assert "stopped: no terrain tile" in capsys.readouterr().err


@pytest.mark.parametrize("value", ["-1", "nan", "inf", "x"])
def test_command_line_refuses_a_tolerance_that_is_negative_or_not_a_finite_number(package, value):
    with pytest.raises(SystemExit):
        terrain.main(["contours", "--tolerance", value])
    assert not (package / "contours.json").exists()


def test_command_line_writes_only_to_the_published_folder(package, tmp_path, monkeypatch):
    elsewhere = tmp_path / "elsewhere"
    write_package(elsewhere, cone_files())
    monkeypatch.setattr(terrain, "WEB_TERRAIN_DIR", elsewhere)
    assert terrain.main(["contours"]) == 2
    assert not (elsewhere / "contours.json").exists()
