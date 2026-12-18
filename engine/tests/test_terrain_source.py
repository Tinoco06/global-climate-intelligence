"""Source side of the terrain builder: tile maths, coverage, guards and the HTTPS client. No network."""
import email.message
import urllib.error

import pytest
import shapely

from gci_engine import terrain_source as source
from gci_engine.validate import GuardError


# ---------------------------------------------------------------- tiles and coverage

def test_tile_maths_at_known_tiles():
    t = source.tile_at(-88.6, 14.5, 10)
    assert t == (10, 259, 470) and t.key == "10/259/470"
    assert source.tile_at(-88.6, 14.5, 9) == (9, 129, 235)
    assert source.tile_at(0.0, 0.0, 1) == (1, 1, 1)
    w, s, e, n = source.tile_bounds(t)
    assert w <= -88.6 < e and s < 14.5 <= n
    assert (e - w) == pytest.approx(360 / 1024)
    assert source.tile_bounds(source.Tile(0, 0, 0)) == pytest.approx((-180, -85.0511288, 180, 85.0511288))


def test_coverage_uses_boxes_up_to_z8_and_honduras_beyond():
    honduras = shapely.box(-88.7, 14.3, -88.5, 14.6)
    tiles = source.coverage(honduras)
    assert tiles == sorted(set(tiles))
    by_zoom = {z: {(t.x, t.y) for t in tiles if t.z == z} for z in range(5, 11)}
    assert by_zoom[5] == {(x, y) for x in (7, 8, 9) for y in (13, 14, 15)}
    assert [len(by_zoom[z]) for z in (6, 7, 8)] == [20, 35, 63]
    for z, buffer_deg in source.COVERAGE_BUFFER_DEG.items():
        zone = honduras.buffer(buffer_deg)
        assert source.tile_at(-88.6, 14.5, z)[1:] in by_zoom[z]
        assert all(zone.intersects(shapely.box(*source.tile_bounds(source.Tile(z, x, y)))) for x, y in by_zoom[z])
    assert len(by_zoom[10]) < 12
    assert source.COVERAGE_BUFFER_DEG == {9: 0.6, 10: 0.12}


def test_only_tiles_that_touch_the_geometry_are_taken():
    line = shapely.LineString([(-89.4, 13.1), (-83.2, 16.4)])
    tiles = source.tiles_touching(line, 9)
    assert all(line.intersects(shapely.box(*source.tile_bounds(t))) for t in tiles)
    assert source.tile_at(-89.4, 13.1, 9) in tiles and source.tile_at(-83.2, 16.4, 9) in tiles
    assert source.tile_at(-89.4, 16.4, 9) not in tiles  # a corner of the box of the line, far from the line


# ---------------------------------------------------------------- guards

def test_source_allow_list():
    header = "srtm/N15W089.tif, gmted/10N090W_20101117_gmted_mea075.tif, etopo1/ETOPO1_Bed_g.tif"
    names = source.parse_sources(header)
    assert len(names) == 3
    source.guard_sources("10/259/470", names)
    for bad in ("srtm/N15W089.tif, inegi/15A.tif", "inegi/15A.tif", "srtmgl1/x.tif", "srtm", "", None):
        with pytest.raises(GuardError):
            source.guard_sources("10/259/470", source.parse_sources(bad))


def test_total_above_the_cap_is_refused():
    assert source.MAX_TOTAL_BYTES == 32_000_000
    source.guard_total(32_000_000)
    with pytest.raises(GuardError, match="cap"):
        source.guard_total(32_000_001)


# ---------------------------------------------------------------- HTTPS client

ADDRESS = "https://example.invalid/9/1/2.png"


class _Reply:
    """Minimal stand-in for the object returned by urlopen."""

    def __init__(self, body, headers, url=ADDRESS):
        self.body, self.headers, self.url = body, headers, url

    def read(self, n=-1):
        return self.body if n < 0 else self.body[:n]

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        return False


@pytest.fixture
def answers(monkeypatch):
    """Prepared answers in place of urlopen, and no real waiting: (answers, requests made, waits asked for)."""
    queue, seen, waits = [], [], []

    def urlopen(req, timeout):
        seen.append(req)
        answer = queue[len(seen) - 1]
        if isinstance(answer, Exception):
            raise answer
        return answer

    monkeypatch.setattr(source.urllib.request, "urlopen", urlopen)
    monkeypatch.setattr(source.time, "sleep", waits.append)
    return queue, seen, waits


def test_client_retries_transient_errors_and_identifies_itself(answers):
    queue, seen, waits = answers
    queue += [urllib.error.URLError("reset"), urllib.error.HTTPError(ADDRESS, 503, "slow down", {}, None),
              _Reply(b"abc", {"Content-Length": "5"}),             # truncated body
              _Reply(b"abcde", {"Content-Length": "5", "ETag": '"1"'}),
              _Reply(b"abcdefgh", {"Content-Length": "8"})]        # larger than planned
    r = source.send_request("GET", ADDRESS, 5)
    assert r.body == b"abcde" and r.headers["etag"] == '"1"'
    assert len(seen) == 4 and all(q.get_header("User-agent") == source.config.USER_AGENT for q in seen)
    assert waits == [1, 2, 4, source.DELAY_S]  # backoff, then the pause after a request that worked
    assert source.DELAY_S > 0 and source.MAX_CONNECTIONS <= 4
    assert source.send_request("GET", ADDRESS, 5).body == b"abcdef"  # one byte past the plan, no more


def test_client_gives_up_after_the_retries_and_at_once_for_a_missing_tile(answers):
    queue, seen, _ = answers
    queue += [urllib.error.HTTPError(ADDRESS, 404, "Not Found", {}, None)]
    with pytest.raises(source.ServiceError, match="9/1/2.png.*404"):
        source.send_request("HEAD", ADDRESS)
    assert len(seen) == 1
    queue += [TimeoutError("timed out")] * source.RETRIES
    with pytest.raises(source.ServiceError, match=f"after {source.RETRIES} attempts.*timed out"):
        source.send_request("HEAD", ADDRESS)
    assert len(seen) == 1 + source.RETRIES


def test_client_stops_at_a_redirect_and_at_an_answer_without_a_size(answers):
    queue, seen, _ = answers
    queue += [_Reply(b"", {"Content-Length": "5"}, url="https://elsewhere.invalid/9/1/2.png"),
              _Reply(b"", {"ETag": '"1"'}), _Reply(b"", {"Content-Length": "5, 7"})]
    for reason in ("redirected", "Content-Length", "Content-Length"):
        with pytest.raises(source.ServiceError, match=reason):
            source.send_request("HEAD", ADDRESS)
    assert len(seen) == 3  # none of them is tried again


def test_client_joins_a_repeated_header_so_no_source_is_hidden(answers):
    headers = email.message.Message()
    for name, value in (("Content-Length", "0"), (source.SOURCES_HEADER, "srtm/N14W089.tif"),
                        (source.SOURCES_HEADER.upper(), "inegi/15A.tif")):
        headers[name] = value
    answers[0].append(_Reply(b"", headers))
    got = source.send_request("HEAD", ADDRESS).headers[source.SOURCES_HEADER]
    assert source.parse_sources(got) == ["srtm/N14W089.tif", "inegi/15A.tif"]
