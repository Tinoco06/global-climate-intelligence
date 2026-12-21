"""PNG and terrarium codec of the terrain builder. Every image below is synthetic."""
import struct
import zlib

import numpy as np
import pytest

from gci_engine import terrain_png
from gci_engine.terrain_png import PngError, decode_png, decode_terrarium, encode_png, encode_terrarium, png_size


# ---------------------------------------------------------------- PNG codec

def _chunk(kind: bytes, data: bytes) -> bytes:
    return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))


def png_from_rows(width, rows, *, depth=8, colour=2, interlace=0, idat_parts=1):
    """PNG file from rows that are already filtered: (filter type, bytes) per row."""
    head = struct.pack(">IIBBBBB", width, len(rows), depth, colour, 0, 0, interlace)
    data = zlib.compress(b"".join(bytes([kind, *line]) for kind, line in rows))
    step = -(-len(data) // idat_parts)
    idat = b"".join(_chunk(b"IDAT", data[i:i + step]) for i in range(0, len(data), step))
    return b"\x89PNG\r\n\x1a\n" + _chunk(b"IHDR", head) + idat + _chunk(b"IEND", b"")


def row_filters(buf):
    """Filter type of every row of an 8-bit RGB file with a single IDAT chunk."""
    width, height = struct.unpack_from(">II", buf, 16)
    start = buf.index(b"IDAT")
    size = struct.unpack_from(">I", buf, start - 4)[0]
    return list(zlib.decompress(buf[start + 4:start + 4 + size])[::1 + 3 * width])[:height]


PRIOR = [50, 10, 200, 42, 10, 90, 42, 30, 250, 200, 30, 7]  # four RGB pixels, the row above

# Expected rows worked out by hand from the PNG specification (section 9). They cover wrap-around at 256,
# an average whose sum passes 255, and the three Paeth predictors.
HAND_MADE = {
    "none": (0, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]),
    "sub": (1, [1, 2, 3, 4, 5, 6, 7, 8, 9, 250, 251, 252], [1, 2, 3, 5, 7, 9, 12, 15, 18, 6, 10, 14]),
    "up": (2, [1, 2, 3, 250, 251, 252, 0, 0, 0, 56, 1, 1], [51, 12, 203, 36, 5, 86, 42, 30, 250, 0, 31, 8]),
    "average": (3, [10] * 9 + [200] * 3, [35, 15, 110, 48, 22, 110, 55, 36, 190, 71, 233, 42]),
    "paeth": (4, [10, 5, 100, 1, 1, 1, 2, 2, 2, 3, 3, 3], [60, 15, 44, 51, 16, 45, 53, 32, 252, 203, 35, 10]),
}


@pytest.mark.parametrize("name", HAND_MADE)
def test_decoder_undoes_each_row_filter(name):
    kind, filtered, expected = HAND_MADE[name]
    img = decode_png(png_from_rows(4, [(0, PRIOR), (kind, filtered)]))
    assert img.shape == (2, 4, 3) and img.dtype == np.uint8
    assert img[0].ravel().tolist() == PRIOR
    assert img[1].ravel().tolist() == expected


def test_paeth_ties_prefer_left_then_up():
    img = decode_png(png_from_rows(2, [(0, [50, 50, 7, 45, 60, 7]), (4, [10, 251, 2, 0, 0, 0])]))
    assert img[1].ravel().tolist() == [60, 45, 9, 60, 60, 9]


def test_decoder_joins_several_idat_chunks():
    rows = [(0, PRIOR), (2, [0] * 12)]
    assert np.array_equal(decode_png(png_from_rows(4, rows, idat_parts=3)), decode_png(png_from_rows(4, rows)))


@pytest.mark.parametrize("channels", [3, 4])
def test_png_round_trip(channels):
    rng = np.random.default_rng(1)
    noise = rng.integers(0, 256, (31, 47, channels), dtype=np.uint8)
    y, x = np.mgrid[0:31, 0:47]
    ramp = np.stack([(3 * x + 5 * y + k) % 256 for k in range(channels)], axis=-1).astype(np.uint8)
    for img in (noise, ramp, np.zeros_like(noise), np.full_like(noise, 255)):
        assert np.array_equal(decode_png(encode_png(img)), img)


def test_encoder_chooses_the_cheapest_filter_per_row():
    row = np.random.default_rng(2).integers(0, 256, (1, 64, 3), dtype=np.uint8)
    assert row_filters(encode_png(np.repeat(row, 4, axis=0)))[1:] == [2, 2, 2]  # equal rows: Up leaves only zeros
    steps = np.repeat(np.arange(0, 192, 3, dtype=np.uint8)[None, :, None], 3, axis=2)
    assert row_filters(encode_png(steps)) == [1]  # a horizontal ramp in the first row: Sub


@pytest.mark.parametrize("kind", range(5))
def test_every_filter_of_the_encoder_decodes_to_the_same_image(kind):
    img = np.random.default_rng(4).integers(0, 4, (12, 9, 3), dtype=np.uint8) * 85  # few values: many Paeth ties
    rows = terrain_png._filter_candidates(img.reshape(12, 27), 3)[kind]
    assert np.array_equal(decode_png(png_from_rows(9, [(kind, row.tolist()) for row in rows])), img)


def test_encoder_uses_the_strongest_compression():
    buf = encode_png(np.zeros((4, 4, 3), np.uint8))
    start = buf.index(b"IDAT") + 4
    assert buf[start:start + 2] == b"\x78\xda"  # zlib header of levels 7 to 9


def test_encoder_accepts_only_rgb_and_rgba():
    with pytest.raises(ValueError, match="channels"):
        encode_png(np.zeros((2, 2, 2), np.uint8))


def test_size_is_read_from_the_header_without_decoding_the_image():
    buf = bytearray(encode_png(np.zeros((5, 7, 4), np.uint8)))
    buf[buf.index(b"IDAT") + 5] ^= 0x01  # the image data is damaged, the header is not
    assert png_size(bytes(buf)) == (7, 5, 4)
    for bad in (b"<html>", bytes(buf[:20]), b"\x89PNG\r\n\x1a\n"):
        with pytest.raises(PngError):
            png_size(bad)


def test_corrupt_crc_is_rejected():
    buf = bytearray(encode_png(np.zeros((4, 4, 3), np.uint8)))
    buf[buf.index(b"IDAT") + 5] ^= 0x01
    with pytest.raises(PngError, match="CRC"):
        decode_png(bytes(buf))


def test_files_outside_the_supported_subset_are_rejected():
    good = png_from_rows(4, [(0, PRIOR)])
    for bad in (b"<html>not a tile</html>", good[:-20], good[:30],
                png_from_rows(4, [(0, PRIOR)], depth=16), png_from_rows(4, [(0, PRIOR)], colour=3),
                png_from_rows(4, [(0, PRIOR)], interlace=1),
                png_from_rows(4, [(5, PRIOR)]),                # unknown row filter
                png_from_rows(4, [(0, PRIOR[:-1])]),           # too little image data
                png_from_rows(4, [(0, PRIOR + [0])])):         # too much image data
        with pytest.raises(PngError):
            decode_png(bad)


# ---------------------------------------------------------------- terrarium encoding

def test_terrarium_decoding_matches_the_documented_example():
    rgb = np.array([[[137, 219, 68], [128, 0, 0], [127, 255, 128]]], np.uint8)
    assert decode_terrarium(rgb).tolist() == [[2523.265625, 0.0, -0.5]]


def test_terrarium_encoding_rounds_to_one_metre_and_keeps_negative_values():
    elevation = np.array([[-4350.4, -0.6, 0.0, 0.4, 0.6, 2849.51]])
    rgb = encode_terrarium(elevation)
    assert rgb.dtype == np.uint8 and not rgb[..., 2].any()
    assert decode_terrarium(rgb).tolist() == [[-4350.0, -1.0, 0.0, 0.0, 1.0, 2850.0]]
    with pytest.raises(ValueError):
        encode_terrarium(np.array([[40000.0]]))
    with pytest.raises(ValueError):
        encode_terrarium(np.array([[np.nan]]))
