"""Shared fixtures. Tests never reach a real provider: a guard refuses every connection that is not
to the loopback interface, and `range_server` is a local HTTP server that answers like the
provider's file tree (HEAD, Range, If-Range, ETag), with scripted failures on demand."""
from __future__ import annotations

import gc
import io
import socket
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import h5py
import numpy as np
import pytest

_LOOPBACK = {"127.0.0.1", "localhost", "::1"}


@pytest.fixture(autouse=True)
def _collect_garbage_first():
    """h5py objects that sit in reference cycles from earlier tests would otherwise be finalised by the
    cyclic GC at a random moment, possibly in the local server's thread while the main thread holds
    h5py's global lock inside a read: a deadlock. Collect them here, in the main thread, with no lock held."""
    gc.collect()
    yield


@pytest.fixture(autouse=True)
def _no_stored_enso(tmp_path_factory, monkeypatch):
    """Package builds in tests never read the RONI file stored on this machine (ADR-0025); a test that needs one
    writes its own synthetic table."""
    from gci_engine import enso
    monkeypatch.setattr(enso, "ENSO_DIR", tmp_path_factory.mktemp("no-enso"))


@pytest.fixture(autouse=True)
def _offline(monkeypatch):
    real = socket.create_connection

    def guarded(address, *args, **kwargs):
        if address[0] not in _LOOPBACK:
            raise RuntimeError(f"network access is blocked in tests: {address[0]}")
        return real(address, *args, **kwargs)

    monkeypatch.setattr(socket, "create_connection", guarded)


class RangeServer:
    """In-memory files served over HTTP. `script(method, path, (status, headers), ...)` queues
    responses that are sent before the normal ones (e.g. 429 with Retry-After). Every request is
    recorded in `log`."""

    def __init__(self):
        self.files: dict[str, dict] = {}
        self.scripted: dict[tuple[str, str], list[tuple[int, dict]]] = {}
        self.log: list[dict] = []
        self.mutex = threading.Lock()
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), _handler(self))
        self.httpd.daemon_threads = True
        self._thread = threading.Thread(target=self.httpd.serve_forever, kwargs={"poll_interval": 0.02},
                                        daemon=True)
        self._thread.start()

    def url(self, path: str) -> str:
        return f"http://127.0.0.1:{self.httpd.server_address[1]}{path}"

    def put(self, path: str, data: bytes, etag: str | None, last_modified: str = "Wed, 16 Dec 2026 14:26:41 GMT"):
        with self.mutex:
            self.files[path] = {"data": bytes(data), "etag": etag, "last_modified": last_modified}

    def script(self, method: str, path: str, *responses: tuple[int, dict]):
        with self.mutex:
            self.scripted.setdefault((method, path), []).extend(responses)

    def requests(self, method: str | None = None) -> list[dict]:
        with self.mutex:
            return [r for r in self.log if method is None or r["method"] == method]

    def close(self):
        self.httpd.shutdown()
        self.httpd.server_close()


def _handler(server: RangeServer):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *args):  # keep the test output clean
            pass

        def do_HEAD(self):
            self._serve("HEAD")

        def do_GET(self):
            self._serve("GET")

        def _send(self, status: int, headers: dict, body: bytes, write_body: bool):
            try:
                self.send_response(status)
                for k, v in headers.items():
                    self.send_header(k, v)
                self.end_headers()
                if write_body and body:
                    self.wfile.write(body)
            except OSError:
                pass  # the client may hang up early (an If-Range answered with the whole file)

        def _serve(self, method: str):
            rec = {"method": method, "path": self.path, "range": self.headers.get("Range"),
                   "if_range": self.headers.get("If-Range"), "user_agent": self.headers.get("User-Agent")}
            with server.mutex:
                server.log.append(rec)
                queue = server.scripted.get((method, self.path))
                scripted = queue.pop(0) if queue else None
                f = server.files.get(self.path)
            get = method == "GET"
            if scripted is not None:
                status, headers = scripted
                rec["status"] = status
                body = b"scripted response"
                self._send(status, {**headers, "Content-Length": str(len(body))}, body, get)
                return
            if f is None:
                rec["status"] = 404
                self._send(404, {"Content-Length": "9"}, b"not found", get)
                return
            data = f["data"]
            base = {"Last-Modified": f["last_modified"], "Accept-Ranges": "bytes",
                    "Content-Type": "application/x-netcdf"}
            if f["etag"]:  # etag=None: a server that sends none
                base["ETag"] = f["etag"]
            rng, if_range = rec["range"], rec["if_range"]
            if get and rng and (if_range is None or if_range == f["etag"]):
                a, b = (int(x) for x in rng.removeprefix("bytes=").split("-"))
                b = min(b, len(data) - 1)
                part = data[a:b + 1]
                rec["status"], rec["bytes"] = 206, len(part)
                self._send(206, {**base, "Content-Range": f"bytes {a}-{b}/{len(data)}",
                                 "Content-Length": str(len(part))}, part, True)
                return
            # HEAD, or a Range whose If-Range validator no longer matches: the whole file (HTTP 200)
            rec["status"] = 200
            self._send(200, {**base, "Content-Length": str(len(data))}, data, get)

    return Handler


@pytest.fixture
def range_server():
    srv = RangeServer()
    yield srv
    srv.close()


def provider_like_h5(pid: str, year: int, n_dekads: int = 3, seed: int = 0) -> tuple[bytes, np.ndarray]:
    """A small file shaped like the provider's yearly files (time, 1, lat, lon) on a 0.25° grid that
    covers the Honduras window. SYNTHETIC values; returns the file bytes and the values."""
    rng = np.random.default_rng(seed)
    lat = np.round(19.875 - 0.25 * np.arange(40), 6)
    lon = np.round(-91.875 + 0.25 * np.arange(48), 6)
    values = rng.normal(0, 1, size=(n_dekads, 1, lat.size, lon.size)).astype("f4")
    values[:, :, 0, 0] = np.nan
    buf = io.BytesIO()
    with h5py.File(buf, "w") as h:
        for k, v in {"01_PROD_CODE": pid, "09_LICENSE": "Creative Commons Attribution v4",
                     "28_PRODUCT_VERSION": "2.0.0", "29_SW_VERSION": "1.2.1"}.items():
            h.attrs[k] = v
        t = h.create_dataset("time", data=np.arange(n_dekads, dtype="f8") * 10)
        t.attrs["units"] = f"days since {year}-01-01 00:00:00"
        h.create_dataset("lat", data=lat)
        h.create_dataset("lon", data=lon)
        ds = h.create_dataset(pid, data=values, chunks=(1, 1, lat.size, lon.size), compression="gzip")
        ds.attrs["_FillValue"] = np.float32(np.nan)
    return buf.getvalue(), values


@pytest.fixture
def provider_h5():
    return provider_like_h5
