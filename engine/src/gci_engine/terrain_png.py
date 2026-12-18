"""PNG and terrarium codec of the terrain builder: standard library and numpy only.

Reads and writes the subset that the terrain tiles use: 8-bit RGB or RGBA, not interlaced, with the five
row filters of the PNG specification (section 9). Anything else is rejected, never guessed.
"""
from __future__ import annotations

import struct
import zlib
from collections.abc import Iterator

import numpy as np

SIGNATURE = b"\x89PNG\r\n\x1a\n"
CHANNELS = {2: 3, 6: 4}  # PNG colour type -> channels: RGB, RGBA
MAX_SIDE = 4096  # pixels; a terrain tile has 256, a larger header is not decompressed
ELEVATION_OFFSET_M = 32768


class PngError(ValueError):
    """The bytes are damaged or are not a PNG file of the supported subset."""


def _chunks(buf: bytes) -> Iterator[tuple[bytes, bytes]]:
    """Type and content of every chunk up to IEND, each with its CRC checked."""
    if not buf.startswith(SIGNATURE):
        raise PngError("not a PNG file (signature)")
    pos = len(SIGNATURE)
    while pos + 12 <= len(buf):
        size, kind = struct.unpack_from(">I4s", buf, pos)
        end = pos + 8 + size
        if end + 4 > len(buf):
            break
        if zlib.crc32(buf[pos + 4:end]) != struct.unpack_from(">I", buf, end)[0]:
            raise PngError(f"CRC mismatch in chunk {kind!r}")
        yield kind, buf[pos + 8:end]
        if kind == b"IEND":
            return
        pos = end + 4
    raise PngError("truncated PNG file")


def _read_header(data: bytes) -> tuple[int, int, int]:
    """Width, height and channels from the content of IHDR."""
    if len(data) != 13:
        raise PngError("IHDR does not have 13 bytes")
    width, height, depth, colour, compression, filtering, interlace = struct.unpack(">IIBBBBB", data)
    if not (0 < width <= MAX_SIDE and 0 < height <= MAX_SIDE):
        raise PngError(f"unsupported size {width} x {height}")
    if depth != 8 or colour not in CHANNELS or compression or filtering or interlace:
        raise PngError(f"unsupported format: bit depth {depth}, colour type {colour}, interlace {interlace}")
    return width, height, CHANNELS[colour]


def _inflate(data: bytes, size: int) -> bytes:
    """Decompressed image data, which must have exactly ``size`` bytes."""
    stream = zlib.decompressobj()
    try:
        raw = stream.decompress(data, size + 1)
    except zlib.error as e:
        raise PngError(f"damaged image data: {e}") from e
    if len(raw) != size or not stream.eof:
        raise PngError(f"image data does not have the {size} bytes of its header")
    return raw


def _undo_average(line: bytes, prior: bytes, bpp: int) -> bytearray:
    """Average filter: every byte adds the floor of the mean of its left and upper bytes."""
    out = bytearray(bpp)  # zeros to the left of the first pixel
    for i, (value, up) in enumerate(zip(line, prior)):
        out.append((value + ((out[i] + up) >> 1)) & 255)
    return out[bpp:]


def _undo_paeth(line: bytes, prior: bytes, bpp: int) -> bytearray:
    """Paeth filter: every byte adds whichever of left, upper and corner is nearest to left + upper - corner."""
    out = bytearray(bpp)
    for i, (value, up, corner) in enumerate(zip(line, prior, bytes(bpp) + prior)):
        left = out[i]
        estimate = left + up - corner
        to_left, to_up, to_corner = abs(estimate - left), abs(estimate - up), abs(estimate - corner)
        if to_left <= to_up and to_left <= to_corner:
            nearest = left
        elif to_up <= to_corner:
            nearest = up
        else:
            nearest = corner
        out.append((value + nearest) & 255)
    return out[bpp:]


def _unfilter(rows: np.ndarray, bpp: int) -> np.ndarray:
    """Undo the filter of every row. Each row needs the one above it; uint8 sums wrap at 256 as specified."""
    out = np.empty((rows.shape[0], rows.shape[1] - 1), np.uint8)
    prior = np.zeros(out.shape[1], np.uint8)
    for i, row in enumerate(rows):
        kind, line = int(row[0]), row[1:]
        if kind == 0:
            out[i] = line
        elif kind == 1:
            out[i] = np.cumsum(line.reshape(-1, bpp), axis=0, dtype=np.uint8).ravel()
        elif kind == 2:
            out[i] = line + prior
        elif kind in (3, 4):
            undo = _undo_average if kind == 3 else _undo_paeth
            out[i] = np.frombuffer(undo(line.tobytes(), prior.tobytes(), bpp), np.uint8)
        else:
            raise PngError(f"unknown row filter {kind}")
        prior = out[i]
    return out


def png_size(buf: bytes) -> tuple[int, int, int]:
    """Width, height and channels that the header declares. The image itself is not read."""
    kind, data = next(_chunks(buf))
    if kind != b"IHDR":
        raise PngError("the first chunk is not IHDR")
    return _read_header(data)


def decode_png(buf: bytes) -> np.ndarray:
    """Pixels of the file as uint8 (height, width, channels)."""
    width, height, channels = png_size(buf)
    stride = width * channels
    raw = _inflate(b"".join(data for kind, data in _chunks(buf) if kind == b"IDAT"), height * (1 + stride))
    rows = np.frombuffer(raw, np.uint8).reshape(height, 1 + stride)
    return _unfilter(rows, channels).reshape(height, width, channels)


def _filter_candidates(raw: np.ndarray, bpp: int) -> np.ndarray:
    """The five filtered versions of every row: (filter type, row, byte)."""
    left, up, corner = np.zeros_like(raw), np.zeros_like(raw), np.zeros_like(raw)
    left[:, bpp:] = raw[:, :-bpp]
    up[1:] = raw[:-1]
    corner[1:, bpp:] = raw[:-1, :-bpp]
    a, b, c = (m.astype(np.int16) for m in (left, up, corner))
    average = ((a + b) >> 1).astype(np.uint8)
    to_left, to_up, to_corner = np.abs(b - c), np.abs(a - c), np.abs(a + b - 2 * c)
    nearest = np.where(to_up <= to_corner, up, corner)
    paeth = np.where((to_left <= to_up) & (to_left <= to_corner), left, nearest)
    return np.stack([raw, raw - left, raw - up, raw - average, raw - paeth])


def _chunk(kind: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def encode_png(pixels: np.ndarray) -> bytes:
    """PNG file of uint8 pixels (height, width, 3 or 4).

    Each row takes the filter with the smallest sum of absolute differences (bytes read as signed), the
    usual heuristic of PNG encoders; the first one wins a tie.
    """
    height, width, channels = pixels.shape
    colour = {n: kind for kind, n in CHANNELS.items()}.get(channels)
    if colour is None:
        raise ValueError(f"{channels} channels: only RGB and RGBA can be written")
    candidates = _filter_candidates(pixels.reshape(height, width * channels), channels)
    cost = np.abs(candidates.view(np.int8).astype(np.int16)).sum(axis=2)
    best = cost.argmin(axis=0)
    rows = np.column_stack([best.astype(np.uint8), candidates[best, np.arange(height)]])
    header = struct.pack(">IIBBBBB", width, height, 8, colour, 0, 0, 0)
    return (SIGNATURE + _chunk(b"IHDR", header) + _chunk(b"IDAT", zlib.compress(rows.tobytes(), 9))
            + _chunk(b"IEND", b""))


def decode_terrarium(pixels: np.ndarray) -> np.ndarray:
    """Elevation in metres: R*256 + G + B/256 - 32768. Exact in float32, which holds its 24 bits."""
    r, g, b = (pixels[..., i].astype(np.float32) for i in range(3))
    return r * 256 + g + b / 256 - ELEVATION_OFFSET_M


def encode_terrarium(elevation: np.ndarray) -> np.ndarray:
    """RGB pixels of the elevations rounded to whole metres, so B is always 0."""
    value = np.rint(elevation) + ELEVATION_OFFSET_M
    if not np.all((value >= 0) & (value <= 65535)):  # also false for NaN
        raise ValueError("elevation outside the range that terrarium can hold")
    value = value.astype(np.int32)
    return np.stack([value >> 8, value & 255, np.zeros_like(value)], axis=-1).astype(np.uint8)
