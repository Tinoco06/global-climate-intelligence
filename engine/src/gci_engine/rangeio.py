"""Read-only, seekable file over HTTP Range requests (for h5py), ported from gci_inspect.py.

Additions over the validated script (docs/08 §2): retries with backoff, a delay between
requests, `If-Range` pinned to the ETag captured at open (a changed file aborts the read),
and a bounded block cache.
"""
from __future__ import annotations

import io
import time
import urllib.error
import urllib.request
from collections import OrderedDict

from . import config


class FileChangedError(RuntimeError):
    """The remote file changed (ETag mismatch) while it was being read."""


def head(url: str, timeout: int = 60) -> dict:
    req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": config.USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        h = r.headers
        return {
            "url": url,
            "status": r.status,
            "content_length": int(h["Content-Length"]),
            "etag": h.get("ETag"),
            "last_modified": h.get("Last-Modified"),
            "accept_ranges": h.get("Accept-Ranges"),
            "content_type": h.get("Content-Type"),
        }


class HttpRangeFile(io.RawIOBase):
    def __init__(self, url: str, block: int = 1 << 20, max_blocks: int = 64,
                 delay_s: float = 0.2, retries: int = 4, timeout: int = 120):
        self.url, self.block, self.max_blocks = url, block, max_blocks
        self.delay_s, self.retries, self.timeout = delay_s, retries, timeout
        self.pos = 0
        self.cache: OrderedDict[int, bytes] = OrderedDict()
        self.requests = 0
        self.bytes = 0
        self.ranges: list[tuple[int, int]] = []
        meta = head(url)
        if meta["accept_ranges"] != "bytes":
            raise RuntimeError("server does not advertise Accept-Ranges: bytes")
        self.size = meta["content_length"]
        self.etag = meta["etag"]
        self.last_modified = meta["last_modified"]

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, off, whence=0):
        self.pos = {0: off, 1: self.pos + off, 2: self.size + off}[whence]
        return self.pos

    def _get(self, start: int, end: int) -> bytes:
        headers = {"User-Agent": config.USER_AGENT, "Range": f"bytes={start}-{end}"}
        if self.etag:
            headers["If-Range"] = self.etag
        last_err: Exception | None = None
        for attempt in range(self.retries):
            if self.requests:
                time.sleep(self.delay_s)
            try:
                req = urllib.request.Request(self.url, headers=headers)
                with urllib.request.urlopen(req, timeout=self.timeout) as r:
                    if r.status == 200:
                        # If-Range failed: the server sends the whole (changed) file instead of a range.
                        raise FileChangedError(f"{self.url}: ETag changed during read (HTTP 200 on If-Range)")
                    if r.status != 206:
                        raise RuntimeError(f"expected HTTP 206, got {r.status}")
                    et = r.headers.get("ETag")
                    if self.etag and et and et != self.etag:
                        raise FileChangedError(f"{self.url}: ETag {et} != {self.etag}")
                    data = r.read()
                self.requests += 1
                self.bytes += len(data)
                self.ranges.append((start, end))
                return data
            except FileChangedError:
                raise
            except (urllib.error.URLError, TimeoutError, ConnectionError, RuntimeError) as e:
                last_err = e
                time.sleep(2 ** attempt)
        raise RuntimeError(f"range request failed after {self.retries} attempts: {last_err}")

    def _fetch_run(self, first: int, last: int) -> None:
        start, end = first * self.block, min((last + 1) * self.block, self.size) - 1
        data = self._get(start, end)
        for i in range(first, last + 1):
            self.cache[i] = data[(i - first) * self.block:(i - first + 1) * self.block]
            self.cache.move_to_end(i)
        while len(self.cache) > self.max_blocks:
            self.cache.popitem(last=False)

    def readinto(self, buf):
        n = min(len(buf), max(0, self.size - self.pos))
        if n == 0:
            return 0
        b0, b1 = self.pos // self.block, (self.pos + n - 1) // self.block
        i = b0
        while i <= b1:
            if i in self.cache:
                i += 1
                continue
            j = i
            while j + 1 <= b1 and (j + 1) not in self.cache:
                j += 1
            self._fetch_run(i, j)
            i = j + 1
        out = b"".join(self.cache[k] for k in range(b0, b1 + 1))
        off = self.pos - b0 * self.block
        buf[:n] = out[off:off + n]
        self.pos += n
        return n
