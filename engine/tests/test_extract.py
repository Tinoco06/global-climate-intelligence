"""extract_remote() against a local server: what it reports when a read fails, and where it logs."""
import json
from pathlib import Path

import pytest

from gci_engine import extract, fetchlog, rangeio

NAME = "spa03_m_gdo_19910101_19911221_t.nc"


class SwapBeforeRequest(rangeio.Pacer):
    """A pacer that runs `swap` just before the n-th request (the provider rewrites the file)."""

    def __init__(self, n, swap):
        super().__init__(0.0)
        self.n, self.swap, self.count = n, swap, 0

    def wait(self):
        self.count += 1
        if self.count == self.n:
            self.swap()
        super().wait()


def test_a_failed_extraction_reports_what_it_transferred_and_writes_nothing(tmp_path, range_server, provider_h5):
    data, _ = provider_h5("spa03", 1991)
    range_server.put(f"/{NAME}", data, '"v1"')
    url = range_server.url(f"/{NAME}")
    hd = rangeio.head(url, pacer=rangeio.Pacer(0.0))
    pacer = SwapBeforeRequest(3, lambda: range_server.put(f"/{NAME}", data[::-1], '"v2"'))
    with pytest.raises(rangeio.FileChangedError) as e:
        extract.extract_remote("spa03", url, NAME, log=lambda *a: None, expected_etag='"v1"', head_meta=hd,
                               pacer=pacer, block=4096, gdo_dir=tmp_path / "gdo", repo_root=tmp_path)
    assert e.value.transferred["requests"] == 2 and e.value.transferred["bytes"] > 0
    assert not (tmp_path / "gdo" / "spa03").exists() and not fetchlog.log_path(tmp_path / "gdo").exists()


def test_an_extraction_outside_the_repository_is_logged_with_its_absolute_path(tmp_path, range_server, provider_h5):
    data, _ = provider_h5("spa03", 1991)
    range_server.put(f"/{NAME}", data, '"v1"')
    gdo, root = tmp_path / "elsewhere" / "gdo", tmp_path / "repo"
    res = extract.extract_remote("spa03", range_server.url(f"/{NAME}"), NAME, log=lambda *a: None,
                                 pacer=rangeio.Pacer(0.0), gdo_dir=gdo, repo_root=root)
    entry = json.loads(fetchlog.log_path(gdo).read_text(encoding="utf-8"))
    assert entry["path"] == str(res.path)
    assert fetchlog.verified_entry(res.path, gdo_dir=gdo, repo_root=root)["sha256"] == res.sha256


def _serve(range_server, provider_h5):
    data, _ = provider_h5("spa03", 1991)
    range_server.put(f"/{NAME}", data, '"v1"')
    return range_server.url(f"/{NAME}")


def _extract(tmp_path, url):
    return extract.extract_remote("spa03", url, NAME, log=lambda *a: None, pacer=rangeio.Pacer(0.0),
                                  gdo_dir=tmp_path / "gdo", repo_root=tmp_path)


def test_bytes_are_charged_when_writing_the_extraction_fails_after_the_download(tmp_path, range_server, provider_h5,
                                                                                monkeypatch):
    url = _serve(range_server, provider_h5)

    def boom(*a, **k):
        raise OSError("disk full")

    monkeypatch.setattr(extract, "write_extraction", boom)
    with pytest.raises(OSError) as e:
        _extract(tmp_path, url)
    assert e.value.transferred["bytes"] > 0 and e.value.transferred["requests"] > 0


def test_bytes_are_charged_when_the_fetch_log_append_fails(tmp_path, range_server, provider_h5, monkeypatch):
    url = _serve(range_server, provider_h5)

    def boom(*a, **k):
        raise OSError("log locked")

    monkeypatch.setattr(extract.fetchlog, "append", boom)
    with pytest.raises(OSError) as e:
        _extract(tmp_path, url)
    assert e.value.transferred["bytes"] > 0


def _flaky_replace(monkeypatch, failures):
    real, calls = Path.replace, {"n": 0}

    def replace(self, target):
        calls["n"] += 1
        if calls["n"] <= failures:
            raise PermissionError("held by another process")
        return real(self, target)

    monkeypatch.setattr(Path, "replace", replace)
    monkeypatch.setattr(extract.time, "sleep", lambda s: None)
    return calls


def test_a_replace_held_by_another_process_is_retried(tmp_path, range_server, provider_h5, monkeypatch):
    url = _serve(range_server, provider_h5)
    calls = _flaky_replace(monkeypatch, 2)
    res = _extract(tmp_path, url)
    assert calls["n"] == 3 and res.path.exists()


def test_a_replace_that_stays_blocked_gives_up_and_charges_the_bytes(tmp_path, range_server, provider_h5, monkeypatch):
    url = _serve(range_server, provider_h5)
    calls = _flaky_replace(monkeypatch, 10_000)
    with pytest.raises(PermissionError) as e:
        _extract(tmp_path, url)
    assert 1 < calls["n"] <= 10 and e.value.transferred["bytes"] > 0


def test_the_temp_file_is_flushed_to_disk_before_it_replaces_the_target(tmp_path, monkeypatch):
    import numpy as np
    order, real_fsync, real_replace = [], extract.os.fsync, Path.replace
    monkeypatch.setattr(extract.os, "fsync", lambda fd: (order.append("fsync"), real_fsync(fd))[1])
    monkeypatch.setattr(Path, "replace", lambda self, t: (order.append("replace"), real_replace(self, t))[1])
    extract.write_extraction(tmp_path / "x.h5", data=np.zeros((1, 2, 2), "f4"), lat=np.array([1.0, 0.0]),
                             lon=np.array([0.0, 1.0]), time=np.array([0.0]), time_units="days since 1991-01-01 00:00:00",
                             dates=["1991-01-01"], attrs={})
    assert order == ["fsync", "replace"]
