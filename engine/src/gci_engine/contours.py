"""Contour lines of an elevation grid, with numpy only: marching squares, joining, Douglas-Peucker, Web Mercator.

Grid positions are (x, y) = (column, row) and rows run southwards, as in a map tile. A node is above a level
when its value is at or above it. Every line keeps the higher ground on its left on a north-up map, so it
runs anticlockwise around a summit and clockwise around a hollow.
"""
from __future__ import annotations

import numpy as np

T, R, B, L = range(4)  # edges of a cell: top, right, bottom, left
JOINED = 16  # added to the case of a saddle whose centre is above the level

# Directed segments of a cell, from one edge to another. The case adds 8 for the top-left corner, 4 for the
# top-right, 2 for the bottom-right and 1 for the bottom-left, when that corner is above the level. A saddle
# (5 or 10) is decided by the mean of its four corners, taken as the value at its centre: below the level the
# two higher corners stay apart; at or above it they join through the centre and the lower corners stay apart.
SEGMENTS: dict[int, tuple[tuple[int, int], ...]] = {
    1: ((B, L),), 2: ((R, B),), 3: ((R, L),), 4: ((T, R),), 6: ((T, B),), 7: ((T, L),),
    8: ((L, T),), 9: ((B, T),), 11: ((R, T),), 12: ((L, R),), 13: ((B, R),), 14: ((L, B),),
    5: ((T, R), (B, L)), 10: ((L, T), (R, B)),
    5 + JOINED: ((T, L), (B, R)), 10 + JOINED: ((R, T), (L, B)),
}
# Corners of every cell at once: top-left, top-right, bottom-right, bottom-left.
CORNERS = (np.s_[:-1, :-1], np.s_[:-1, 1:], np.s_[1:, 1:], np.s_[1:, :-1])


# ---------------------------------------------------------------- marching squares

def _cell_edges(rows: int, cols: int, r: np.ndarray, c: np.ndarray) -> np.ndarray:
    """Ids of the top, right, bottom and left edges of the cells whose top-left node is (r, c): shape (4, n).

    Horizontal edges come first, row by row; edge (r, c) joins nodes (r, c) and (r, c + 1). Vertical edges
    follow; edge (r, c) joins nodes (r, c) and (r + 1, c).
    """
    top = r * (cols - 1) + c
    left = rows * (cols - 1) + r * cols + c
    return np.stack([top, left + 1, top + cols - 1, left])


def edge_points(z: np.ndarray, level: float, ids: np.ndarray) -> np.ndarray:
    """Where the level crosses each edge, interpolated linearly between its two nodes: (n, 2) positions."""
    rows, cols = z.shape
    across = ids < rows * (cols - 1)  # horizontal edges
    k = np.where(across, ids, ids - rows * (cols - 1))
    width = np.where(across, cols - 1, cols)
    r, c = k // width, k % width
    a, b = z[r, c], z[r + ~across, c + across]
    t = (level - a) / (b - a)
    return np.column_stack([c + t * across, r + t * ~across])


def segments(z: np.ndarray, valid: np.ndarray, level: float) -> tuple[np.ndarray, np.ndarray]:
    """Directed segments of one level as (start, end) edge ids. A cell with a node that is not valid has none."""
    rows, cols = z.shape
    if rows < 2 or cols < 2:
        return np.zeros(0, np.int64), np.zeros(0, np.int64)
    above = z >= level
    case = sum(above[s].astype(np.int8) << (3 - i) for i, s in enumerate(CORNERS))
    centre = sum(z[s] for s in CORNERS) / 4 >= level
    case = np.where(((case == 5) | (case == 10)) & centre, case + JOINED, case)
    case = np.where(np.logical_and.reduce([valid[s] for s in CORNERS]), case, 0)
    cells = np.flatnonzero((case != 0) & (case != 15))
    kinds = case.ravel()[cells]
    edges = _cell_edges(rows, cols, *np.divmod(cells.astype(np.int64), cols - 1))
    starts, ends = [np.zeros(0, np.int64)], [np.zeros(0, np.int64)]
    for kind, pairs in SEGMENTS.items():
        chosen = kinds == kind
        for a, b in pairs:
            starts.append(edges[a, chosen])
            ends.append(edges[b, chosen])
    return np.concatenate(starts), np.concatenate(ends)


def _follow(following: dict[int, int], head: int) -> list[int]:
    """Edge ids from ``head`` along the segments, removing each segment it takes."""
    chain = [head]
    while chain[-1] in following:
        chain.append(following.pop(chain[-1]))
    return chain


def join(starts: np.ndarray, ends: np.ndarray) -> list[list[int]]:
    """Chains of edge ids from directed segments: open lines first, from an edge where no segment ends, then
    closed rings, which repeat their first id at the end. An edge starts one segment and ends one at most."""
    following = dict(zip(starts.tolist(), ends.tolist()))
    ended = set(ends.tolist())
    if len(following) != len(starts) or len(ended) != len(ends):
        raise ValueError("an edge starts or ends more than one segment")
    chains = [_follow(following, head) for head in [s for s in following if s not in ended]]
    while following:
        chains.append(_follow(following, next(iter(following))))
    return chains


def trace(z: np.ndarray, valid: np.ndarray, level: float) -> list[np.ndarray]:
    """Contour lines of one level as (n, 2) grid positions. A closed ring repeats its first position at the end."""
    z = np.asarray(z, np.float64)
    chains = join(*segments(z, valid, level))
    if not chains:
        return []
    points = edge_points(z, level, np.concatenate(chains))
    return np.split(points, np.cumsum([len(chain) for chain in chains])[:-1])


# ---------------------------------------------------------------- simplification

def length(points: np.ndarray) -> float:
    """Length of a polyline."""
    return float(np.hypot(*np.diff(points, axis=0).T).sum())


def _farthest(points: np.ndarray, first: int, last: int) -> tuple[int, float]:
    """The point between two others that lies farthest from the segment joining them, and its distance.

    (first, -1) when there is none between them. The distance is taken to the segment, not to its line, so a
    segment of zero length, as in a closed ring, measures from its single point.
    """
    if last - first < 2:
        return first, -1.0
    a, b, inner = points[first], points[last], points[first + 1:last]
    ab, ap = b - a, inner - a
    norm = float(ab @ ab)
    to_ends = np.minimum(np.hypot(*ap.T), np.hypot(*(inner - b).T))
    if norm == 0:
        d = to_ends
    else:
        t = ap @ ab / norm
        across = np.abs(ap[:, 0] * ab[1] - ap[:, 1] * ab[0]) / np.sqrt(norm)
        d = np.where((t < 0) | (t > 1), to_ends, across)
    i = int(d.argmax())
    return first + 1 + i, float(d[i])


def simplify(points: np.ndarray, tolerance: float) -> np.ndarray:
    """Douglas-Peucker: the points that lie farther than ``tolerance`` from the simplified line, and the ends.

    A closed ring keeps a triangle at least: it is cut first at the point farthest from its start, and the
    point farthest from either of those two chords stays as well.
    """
    if not tolerance >= 0:  # also false for NaN
        raise ValueError(f"tolerance {tolerance!r}: it must be 0 or more")
    if len(points) < 3:
        return points
    last = len(points) - 1
    cuts = [0, last]
    if np.array_equal(points[0], points[last]):
        middle = _farthest(points, 0, last)[0]
        third = max(_farthest(points, 0, middle), _farthest(points, middle, last), key=lambda f: f[1])[0]
        cuts = sorted({0, middle, third, last})
    keep = np.zeros(len(points), bool)
    keep[cuts] = True
    spans = list(zip(cuts[:-1], cuts[1:]))
    while spans:
        first, end = spans.pop()
        i, d = _farthest(points, first, end)
        if d > tolerance:
            keep[i] = True
            spans += [(first, i), (i, end)]
    return points[keep]


# ---------------------------------------------------------------- Web Mercator

def pixel_to_lonlat(x: np.ndarray, y: np.ndarray, zoom: int, tile_size: int = 256) -> tuple[np.ndarray, np.ndarray]:
    """Longitude and latitude in degrees of positions in the global pixels of a zoom level: (0, 0) is the
    north-west corner of the world and y runs southwards."""
    world = tile_size * 2.0 ** zoom
    lon = np.asarray(x, np.float64) / world * 360 - 180
    lat = np.degrees(np.arctan(np.sinh(np.pi * (1 - 2 * np.asarray(y, np.float64) / world))))
    return lon, lat


def lonlat_to_pixel(lon: np.ndarray, lat: np.ndarray, zoom: int, tile_size: int = 256) -> tuple[np.ndarray, np.ndarray]:
    """Global pixel position of longitudes and latitudes in degrees: the inverse of pixel_to_lonlat."""
    world = tile_size * 2.0 ** zoom
    x = (np.asarray(lon, np.float64) + 180) / 360 * world
    y = (1 - np.arcsinh(np.tan(np.radians(np.asarray(lat, np.float64)))) / np.pi) / 2 * world
    return x, y
