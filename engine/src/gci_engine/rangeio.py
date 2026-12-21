"""Read-only, seekable file over HTTP Range requests (for h5py), ported from gci_inspect.py.

Additions over the validated script (docs/08 §2, design note 2026-12-17 D5 and D7):
- a pacer that keeps a minimum delay between any two requests of a run (HEAD, listings, Range);
- retries only for transient failures (network errors, HTTP 5xx and 429), with exponential backoff
  or the server's Retry-After on 429/503, and no sleep after the last attempt; any other 4xx
  (403, 404, ...) fails at once;
- `If-Range` pinned to the (strong) ETag captured at open, and the ETag and Content-Range of every
  answer checked: a changed file aborts the read, and so does a server that ignores Range (its body is
  never read); an optional ETag expected from the plan is checked before any data is read;
- a bounded block cache with a configurable block size; contiguous missing blocks are fetched in one
  request.
"""
from __future__ import annotations

import datetime as dt
import email.utils
import http.client
import io
import re
import time
import urllib.error
import urllib.request
from collections import OrderedDict
from typing import Callable

from . import config


class FileChangedError(RuntimeError):
    """The remote file changed (ETag mismatch) before or while it was being read."""


class HttpStatusError(RuntimeError):
    """An HTTP error status that is not retried (any 4xx but 429), or a Retry-After too long to wait."""

    def __init__(self, url: str, status: int, retry_after: float | None = None, detail: str = ""):
        self.url, self.status, self.retry_after = url, status, retry_after
        msg = f"HTTP {status} for {url}"
        if retry_after is not None:
            msg += f" (Retry-After {retry_after:g} s)"
        super().__init__(msg + (f": {detail}" if detail else ""))


class RequestFailedError(RuntimeError):
    """A request kept failing with transient errors until its attempts ran out."""


RETRYABLE_STATUS = frozenset({429, 500, 502, 503, 504})
RETRY_AFTER_STATUS = frozenset({429, 503})


class Pacer:
    """Keeps at least `delay_s` seconds between the end of one request and the start of the next.

    One pacer is shared by every request of a run. Its `sleep` also serves the retry backoff, so a
    test can replace time completely (`clock`, `sleep`)."""

    def __init__(self, delay_s: float | None = None, *, clock: Callable[[], float] = time.monotonic,
                 sleep: Callable[[float], None] = time.sleep):
        self.delay_s = config.REQUEST_DELAY_S if delay_s is None else float(delay_s)
        self.clock, self._sleep = clock, sleep
        self._last: float | None = None

    def wait(self) -> None:
        if self._last is not None:
            remaining = self._last + self.delay_s - self.clock()
            if remaining > 0:
                self._sleep(remaining)

    def done(self) -> None:
        self._last = self.clock()

    def sleep(self, seconds: float) -> None:
        if seconds > 0:
            self._sleep(seconds)


_DEFAULT_PACER: list[Pacer] = []


def default_pacer() -> Pacer:
    """The process-wide pacer used when a caller does not pass its own."""
    if not _DEFAULT_PACER:
        _DEFAULT_PACER.append(Pacer())
    return _DEFAULT_PACER[0]


def parse_retry_after(value: str | None, now: dt.datetime | None = None) -> float | None:
    """Seconds to wait from a Retry-After header (delta-seconds or HTTP-date); None if absent or invalid."""
    if value is None:
        return None
    value = value.strip()
    if value.isascii() and value.isdigit():
        return float(value)
    try:
        when = email.utils.parsedate_to_datetime(value)
    except (TypeError, ValueError):
        return None
    if when.tzinfo is None:
        when = when.replace(tzinfo=dt.timezone.utc)
    now = now or dt.datetime.now(dt.timezone.utc)
    return max(0.0, (when - now).total_seconds())


def _backoff(attempt: int) -> float:
    return float(2 ** (attempt - 1))  # 1, 2, 4, ... seconds


def request(url: str, *, method: str = "GET", headers: dict | None = None, pacer: Pacer | None = None,
            retries: int | None = None, timeout: float = 120,
            on_retry: Callable[[dict], None] | None = None,
            check: Callable[[int, object], None] | None = None) -> tuple[int, object, bytes]:
    """One HTTP request with pacing and the retry policy. Returns (status, headers, body).

    `check(status, headers)` runs before the body is read; it may raise (FileChangedError, ...) to
    abort without reading the body and without retrying."""
    pacer = pacer or default_pacer()
    attempts = config.HTTP_RETRIES if retries is None else max(1, int(retries))
    hdrs = {"User-Agent": config.USER_AGENT, **(headers or {})}
    last = ""
    for attempt in range(1, attempts + 1):
        pacer.wait()
        status = None
        try:
            req = urllib.request.Request(url, method=method, headers=hdrs)
            with urllib.request.urlopen(req, timeout=timeout) as r:
                if check:
                    check(r.status, r.headers)
                body = b"" if method == "HEAD" else r.read()
                return r.status, r.headers, body
        except urllib.error.HTTPError as e:
            status = e.code
            retry_after = parse_retry_after(e.headers.get("Retry-After") if e.headers else None)
            e.close()
            if status not in RETRYABLE_STATUS:
                raise HttpStatusError(url, status) from None
            if retry_after is not None and retry_after > config.RETRY_AFTER_MAX_S:
                raise HttpStatusError(url, status, retry_after, "longer than RETRY_AFTER_MAX_S; not waited") from None
            use_header = retry_after is not None and status in RETRY_AFTER_STATUS
            wait = max(retry_after, _backoff(attempt)) if use_header else _backoff(attempt)
            last = f"HTTP {status}"
        except (urllib.error.URLError, http.client.HTTPException, OSError) as e:
            wait, last = _backoff(attempt), f"{type(e).__name__}: {e}"
        finally:
            pacer.done()
        if attempt == attempts:
            break  # no sleep after the last attempt
        if on_retry:
            on_retry({"url": url, "method": method, "attempt": attempt, "status": status, "error": last,
                      "wait_s": float(wait)})
        pacer.sleep(wait)
    raise RequestFailedError(f"{method} {url} failed after {attempts} attempts: {last}")


def head(url: str, timeout: float = 60, *, pacer: Pacer | None = None, retries: int | None = None,
         on_retry: Callable[[dict], None] | None = None) -> dict:
    status, h, _ = request(url, method="HEAD", pacer=pacer, retries=retries, timeout=timeout, on_retry=on_retry)
    length = h.get("Content-Length")
    if length is None:
        raise RuntimeError(f"HEAD {url}: no Content-Length")
    return {
        "url": url,
        "status": status,
        "content_length": int(length),
        "etag": h.get("ETag"),
        "last_modified": h.get("Last-Modified"),
        "accept_ranges": h.get("Accept-Ranges"),
        "content_type": h.get("Content-Type"),
    }


class HttpRangeFile(io.RawIOBase):
    """`head_meta` (a `head()` result) avoids a second HEAD; `expected_etag` refuses a file that is
    no longer the one the plan checked."""

    def __init__(self, url: str, *, block: int | None = None, pacer: Pacer | None = None,
                 retries: int | None = None, timeout: float = 120, expected_etag: str | None = None,
                 head_meta: dict | None = None, on_retry: Callable[[dict], None] | None = None,
                 cache_bytes: int | None = None):
        self.url = url
        self.block = int(block or config.RANGE_BLOCK_BYTES)
        self.max_blocks = max(4, int(cache_bytes or config.RANGE_CACHE_BYTES) // self.block)
        self.pacer = pacer or default_pacer()
        self.retries, self.timeout, self.on_retry = retries, timeout, on_retry
        self.pos = 0
        self.cache: OrderedDict[int, bytes] = OrderedDict()
        self.requests = 0
        self.bytes = 0
        self.ranges: list[tuple[int, int]] = []
        meta = head_meta if head_meta is not None else head(url, pacer=self.pacer, retries=retries,
                                                            on_retry=on_retry)
        if meta.get("accept_ranges") != "bytes":
            raise RuntimeError("server does not advertise Accept-Ranges: bytes")
        if expected_etag is not None and meta.get("etag") != expected_etag:
            raise FileChangedError(f"{url}: ETag {meta.get('etag')} != {expected_etag} recorded in the plan")
        self.size = int(meta["content_length"])
        self.etag = meta.get("etag")
        self.last_modified = meta.get("last_modified")
        # RFC 9110 §13.1.5: If-Range needs a strong validator; a weak ETag is only compared per answer
        self._if_range = self.etag if self.etag and not self.etag.startswith("W/") else None

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, off, whence=0):
        self.pos = {0: off, 1: self.pos + off, 2: self.size + off}[whence]
        return self.pos

    def _check(self, status: int, headers, start: int, end: int) -> None:
        """Runs before the body is read: a wrong answer is refused without downloading it."""
        et = headers.get("ETag")
        if self.etag and et and et != self.etag:
            raise FileChangedError(f"{self.url}: ETag {et} != {self.etag}: the file changed during the read")
        if status == 200:
            if self._if_range and not et:
                raise FileChangedError(f"{self.url}: HTTP 200 on If-Range: the file changed during the read")
            raise HttpStatusError(self.url, 200, detail="the server ignored the Range header and sent the whole "
                                                        "file; its body was not read")
        if status != 206:
            raise HttpStatusError(self.url, status, detail="expected 206 Partial Content")
        cr = (headers.get("Content-Range") or "").strip()
        m = re.fullmatch(r"bytes (\d+)-(\d+)/(\d+|\*)", cr)
        if not m or (int(m.group(1)), int(m.group(2))) != (start, end) or m.group(3) not in ("*", str(self.size)):
            raise HttpStatusError(self.url, 206, detail=f"Content-Range {cr!r} does not match the requested "
                                                        f"bytes {start}-{end}/{self.size}")

    def _get(self, start: int, end: int) -> bytes:
        headers = {"Range": f"bytes={start}-{end}"}
        if self._if_range:
            headers["If-Range"] = self._if_range
        _, _, data = request(self.url, headers=headers, pacer=self.pacer, retries=self.retries,
                             timeout=self.timeout, on_retry=self.on_retry,
                             check=lambda status, hdrs: self._check(status, hdrs, start, end))
        if len(data) != end - start + 1:
            raise RuntimeError(f"{self.url}: range {start}-{end} returned {len(data)} bytes")
        self.requests += 1
        self.bytes += len(data)
        self.ranges.append((start, end))
        return data

    def _fetch_run(self, first: int, last: int) -> dict[int, bytes]:
        start, end = first * self.block, min((last + 1) * self.block, self.size) - 1
        data = self._get(start, end)
        blocks = {i: data[(i - first) * self.block:(i - first + 1) * self.block] for i in range(first, last + 1)}
        for i, b in blocks.items():
            self.cache[i] = b
            self.cache.move_to_end(i)
        while len(self.cache) > self.max_blocks:
            self.cache.popitem(last=False)
        return blocks

    def readinto(self, buf):
        n = min(len(buf), max(0, self.size - self.pos))
        if n == 0:
            return 0
        b0, b1 = self.pos // self.block, (self.pos + n - 1) // self.block
        pieces: dict[int, bytes] = {}  # this read's blocks: a read larger than the cache still assembles
        i = b0
        while i <= b1:
            if i in self.cache:
                self.cache.move_to_end(i)
                pieces[i] = self.cache[i]
                i += 1
                continue
            j = i
            while j + 1 <= b1 and (j + 1) not in self.cache:
                j += 1
            pieces.update(self._fetch_run(i, j))
            i = j + 1
        out = b"".join(pieces[k] for k in range(b0, b1 + 1))
        off = self.pos - b0 * self.block
        buf[:n] = out[off:off + n]
        self.pos += n
        return n
