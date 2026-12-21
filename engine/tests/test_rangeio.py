"""HTTP Range reader against a local server (no network): block size, If-Range, Retry-After,
no retry of other 4xx, no sleep after the last attempt, pacing between requests (D5, D7)."""
import datetime as dt
import io

import h5py
import numpy as np
import pytest

from gci_engine import config, rangeio


class FakeTime:
    """A clock that only moves when someone sleeps; every sleep is recorded."""

    def __init__(self):
        self.now = 1000.0
        self.sleeps: list[float] = []

    def clock(self):
        return self.now

    def sleep(self, s):
        self.sleeps.append(round(s, 6))
        self.now += s


def _pacer(delay=0.0):
    t = FakeTime()
    return rangeio.Pacer(delay, clock=t.clock, sleep=t.sleep), t


def _big_h5() -> bytes:
    """4 dekads × 512 × 1024 float32 in 256 × 256 gzip chunks (~240 KB each), written in time order:
    the same chunk of consecutive dekads lies ~1.9 MB apart, and all metadata is in the first 64 KiB."""
    rng = np.random.default_rng(0)
    buf = io.BytesIO()
    with h5py.File(buf, "w") as h:
        h.create_dataset("lat", data=np.linspace(20, 10, 512))
        h.create_dataset("lon", data=np.linspace(-95, -75, 1024))
        ds = h.create_dataset("spc03", shape=(4, 1, 512, 1024), dtype="f4", chunks=(1, 1, 256, 256),
                              compression="gzip")
        ds[...] = rng.normal(size=(4, 1, 512, 1024)).astype("f4")
    return buf.getvalue()


def _read_window(url: str, block: int):
    pacer, _ = _pacer()
    f = rangeio.HttpRangeFile(url, block=block, pacer=pacer)
    with h5py.File(f, "r") as h:
        ds = h["spc03"]
        h["lat"][:], h["lon"][:]
        metadata_requests = f.requests
        # one chunk per dekad (rows 256-511, columns 512-767), never inside the first MiB of the file
        window = np.stack([ds[t, 0, 300:400, 600:700] for t in range(4)])
    return window, f.requests - metadata_requests, f.bytes


def test_64k_blocks_transfer_fewer_bytes_with_the_same_data_requests(range_server):
    data = _big_h5()
    range_server.put("/big.nc", data, '"big-1"')
    url = range_server.url("/big.nc")
    w64, data_requests_64k, bytes_64k = _read_window(url, 64 * 1024)
    w1m, data_requests_1m, bytes_1m = _read_window(url, 1 << 20)
    with h5py.File(io.BytesIO(data), "r") as h:
        expected = h["spc03"][:, 0, 300:400, 600:700]
    assert np.array_equal(w64, expected) and np.array_equal(w1m, expected)
    assert data_requests_64k == data_requests_1m == 4  # one merged request per chunk, whatever the block
    assert bytes_64k < bytes_1m / 2


def test_default_block_is_64k_and_contiguous_blocks_are_merged(range_server):
    payload = bytes(range(256)) * 4096  # 1 MiB
    range_server.put("/f.nc", payload, '"f-1"')
    pacer, _ = _pacer()
    f = rangeio.HttpRangeFile(range_server.url("/f.nc"), pacer=pacer)
    assert f.block == config.RANGE_BLOCK_BYTES == 64 * 1024
    f.seek(10_000)
    assert f.read(300_000) == payload[10_000:310_000]  # spans 5 blocks
    assert f.requests == 1 and f.ranges == [(0, 5 * 65536 - 1)]


def test_a_file_rewritten_during_the_read_raises_file_changed(range_server):
    range_server.put("/f.nc", b"a" * 200_000, '"v1"')
    pacer, _ = _pacer()
    f = rangeio.HttpRangeFile(range_server.url("/f.nc"), pacer=pacer)
    f.read(10)
    range_server.put("/f.nc", b"b" * 200_000, '"v2"')  # the provider rewrites the file in place
    f.seek(150_000)
    with pytest.raises(rangeio.FileChangedError):
        f.read(10)
    gets = range_server.requests("GET")
    assert gets[-1]["if_range"] == '"v1"' and gets[-1]["status"] == 200
    assert len(gets) == 2  # not retried


def test_open_refuses_a_file_whose_etag_differs_from_the_plan(range_server):
    range_server.put("/f.nc", b"x" * 1000, '"v2"')
    pacer, _ = _pacer()
    with pytest.raises(rangeio.FileChangedError):
        rangeio.HttpRangeFile(range_server.url("/f.nc"), pacer=pacer, expected_etag='"v1"')
    assert range_server.requests("GET") == []


def test_429_with_retry_after_is_respected(range_server):
    range_server.put("/f.nc", b"z" * 1000, '"v1"')
    range_server.script("GET", "/f.nc", (429, {"Retry-After": "7"}))
    pacer, t = _pacer(delay=1.0)
    retries = []
    f = rangeio.HttpRangeFile(range_server.url("/f.nc"), pacer=pacer, on_retry=retries.append)
    assert f.read(10) == b"z" * 10
    assert [r["status"] for r in range_server.requests("GET")] == [429, 206]
    assert t.sleeps == [1.0, 7.0]  # the pause after HEAD, then the server's Retry-After
    assert retries == [{"url": f.url, "method": "GET", "attempt": 1, "status": 429, "error": "HTTP 429",
                        "wait_s": 7.0}]


def test_503_retry_after_longer_than_the_maximum_is_not_waited(range_server, monkeypatch):
    monkeypatch.setattr(config, "RETRY_AFTER_MAX_S", 60.0)
    range_server.script("HEAD", "/f.nc", (503, {"Retry-After": "3600"}))
    pacer, t = _pacer(delay=1.0)
    with pytest.raises(rangeio.HttpStatusError) as e:
        rangeio.head(range_server.url("/f.nc"), pacer=pacer)
    assert e.value.status == 503 and e.value.retry_after == 3600
    assert t.sleeps == [] and len(range_server.requests()) == 1


def test_404_is_not_retried(range_server):
    pacer, t = _pacer(delay=1.0)
    with pytest.raises(rangeio.HttpStatusError) as e:
        rangeio.head(range_server.url("/missing.nc"), pacer=pacer)
    assert e.value.status == 404
    assert len(range_server.requests()) == 1 and t.sleeps == []


def test_403_on_a_range_read_is_not_retried(range_server):
    range_server.put("/f.nc", b"x" * 1000, '"v1"')
    range_server.script("GET", "/f.nc", (403, {}))
    pacer, _ = _pacer()
    f = rangeio.HttpRangeFile(range_server.url("/f.nc"), pacer=pacer)
    with pytest.raises(rangeio.HttpStatusError) as e:
        f.read(10)
    assert e.value.status == 403 and len(range_server.requests("GET")) == 1


def test_transient_errors_back_off_but_never_sleep_after_the_last_attempt(range_server):
    range_server.script("HEAD", "/f.nc", (500, {}), (502, {}), (504, {}))
    pacer, t = _pacer()
    with pytest.raises(rangeio.RequestFailedError):
        rangeio.head(range_server.url("/f.nc"), pacer=pacer, retries=3)
    assert len(range_server.requests("HEAD")) == 3
    assert t.sleeps == [1.0, 2.0]


def test_requests_are_spaced_by_the_delay_and_identify_the_engine(range_server):
    range_server.put("/f.nc", bytes(300_000), '"v1"')
    pacer, t = _pacer(delay=1.0)
    f = rangeio.HttpRangeFile(range_server.url("/f.nc"), pacer=pacer)  # HEAD
    f.read(10)
    f.seek(200_000)
    f.read(10)  # a second, non-contiguous block
    assert t.sleeps == [1.0, 1.0]
    assert {r["user_agent"] for r in range_server.requests()} == {config.USER_AGENT}


def test_parse_retry_after():
    now = dt.datetime(2026, 12, 17, 12, 0, 0, tzinfo=dt.timezone.utc)
    assert rangeio.parse_retry_after("120", now) == 120
    assert rangeio.parse_retry_after("Thu, 17 Dec 2026 12:00:30 GMT", now) == 30
    assert rangeio.parse_retry_after("Thu, 17 Dec 2026 11:00:00 GMT", now) == 0
    assert rangeio.parse_retry_after(None, now) is None
    assert rangeio.parse_retry_after("soon", now) is None
    assert rangeio.parse_retry_after("\u00b2", now) is None  # a digit for str.isdigit(), not for float()


def test_a_retry_after_of_zero_still_backs_off(range_server):
    range_server.put("/f.nc", b"z" * 1000, '"v1"')
    range_server.script("GET", "/f.nc", (429, {"Retry-After": "0"}))
    pacer, t = _pacer()
    f = rangeio.HttpRangeFile(range_server.url("/f.nc"), pacer=pacer)
    assert f.read(3) == b"zzz" and t.sleeps == [1.0]


def test_a_server_that_ignores_range_is_not_taken_for_a_changed_file(range_server):
    range_server.put("/f.nc", b"x" * 1000, '"v1"')
    range_server.script("GET", "/f.nc", (200, {"ETag": '"v1"'}))
    pacer, _ = _pacer()
    f = rangeio.HttpRangeFile(range_server.url("/f.nc"), pacer=pacer)
    with pytest.raises(rangeio.HttpStatusError, match="ignored the Range") as e:
        f.read(10)
    assert e.value.status == 200 and f.bytes == 0 and len(range_server.requests("GET")) == 1


def test_a_weak_etag_is_never_sent_in_if_range(range_server):
    range_server.put("/f.nc", b"x" * 1000, 'W/"v1"')
    pacer, _ = _pacer()
    f = rangeio.HttpRangeFile(range_server.url("/f.nc"), pacer=pacer)
    assert f.read(10) == b"x" * 10
    assert range_server.requests("GET")[0]["if_range"] is None  # RFC 9110: If-Range needs a strong ETag


def test_a_206_with_other_bytes_is_rejected(range_server):
    range_server.put("/f.nc", b"x" * 1000, '"v1"')
    range_server.script("GET", "/f.nc", (206, {"ETag": '"v1"', "Content-Range": "bytes 100-116/1000"}))
    pacer, _ = _pacer()
    f = rangeio.HttpRangeFile(range_server.url("/f.nc"), block=17, pacer=pacer)  # asks bytes 0-16
    with pytest.raises(rangeio.HttpStatusError, match="Content-Range"):
        f.read(10)
    assert f.bytes == 0


def test_a_read_larger_than_the_cache_is_still_assembled(range_server):
    payload = bytes(range(256)) * 4096
    range_server.put("/f.nc", payload, '"v1"')
    pacer, _ = _pacer()
    f = rangeio.HttpRangeFile(range_server.url("/f.nc"), block=65536, cache_bytes=1, pacer=pacer)  # 4 blocks
    f.seek(1000)
    assert f.read(10 * 65536) == payload[1000:1000 + 10 * 65536]
    assert len(f.cache) <= f.max_blocks
