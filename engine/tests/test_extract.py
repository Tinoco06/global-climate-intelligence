"""extract_remote() against a local server: what it reports when a read fails, and where it logs."""
import json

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
