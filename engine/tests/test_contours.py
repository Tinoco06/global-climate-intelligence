"""Contour tracing on synthetic grids: marching squares, saddles, joining, Douglas-Peucker and Web Mercator.

No files and no real elevations. The terrain package side (tiles, contours.json, index entry) is in
test_terrain_contours.py.
"""
import numpy as np
import pytest

from gci_engine import contours, terrain_source as source

CENTRE = (50.3, 49.6)  # between nodes, so no node sits exactly on a level


def grid_of(f, rows=101, cols=101):
    y, x = np.mgrid[0:rows, 0:cols].astype(float)
    return f(x, y)


def cone(x, y):
    """1000 m summit at CENTRE, falling 20 m per pixel."""
    return 1000 - 20 * np.hypot(x - CENTRE[0], y - CENTRE[1])


def lines_of(z, level, valid=None):
    return contours.trace(z, np.ones(z.shape, bool) if valid is None else valid, level)


def is_ring(line):
    return np.array_equal(line[0], line[-1])


def area_on_map(line):
    """Shoelace area with north up (grid rows run south): positive when the ring runs anticlockwise."""
    x, y = line[:, 0], -line[:, 1]
    return 0.5 * float(np.sum(x[:-1] * y[1:] - x[1:] * y[:-1]))


def distance_to_polyline(points, line):
    """Distance from every point to the nearest segment of a polyline."""
    a, b = line[:-1], line[1:]
    ab = b - a
    t = np.clip(np.einsum("pkd,kd->pk", points[:, None] - a, ab) / np.maximum((ab ** 2).sum(1), 1e-300), 0, 1)
    nearest = a + t[..., None] * ab
    return np.hypot(*(points[:, None] - nearest).transpose(2, 0, 1)).min(axis=1)


# ---------------------------------------------------------------- marching squares

@pytest.mark.parametrize("level", [250, 500, 750])
def test_a_cone_gives_one_closed_ring_per_level_at_the_expected_radius(level):
    [ring] = lines_of(grid_of(cone), level)
    assert is_ring(ring) and len(ring) > 40
    radius = np.hypot(ring[:, 0] - CENTRE[0], ring[:, 1] - CENTRE[1])
    assert np.allclose(radius, (1000 - level) / 20, atol=0.05)


def test_a_pyramid_gives_square_rings_through_the_middle_of_the_edges():
    z = grid_of(lambda x, y: 900 - 30 * np.maximum(abs(x - 50.5), abs(y - 50.5)))
    [ring] = lines_of(z, 300)
    assert is_ring(ring)
    assert np.allclose(np.maximum(abs(ring[:, 0] - 50.5), abs(ring[:, 1] - 50.5)), 20)
    assert (ring[:, 0].min(), ring[:, 0].max(), ring[:, 1].min(), ring[:, 1].max()) == (30.5, 70.5, 30.5, 70.5)


def test_rings_are_nested_and_never_touch_across_levels():
    z = grid_of(cone)
    radii = [np.hypot(*(lines_of(z, level)[0] - CENTRE).T) for level in (300, 400, 500)]
    assert radii[0].min() > radii[1].max() and radii[1].min() > radii[2].max()


def test_lines_keep_the_higher_ground_on_their_left_on_a_north_up_map():
    z = grid_of(cone)
    [summit] = lines_of(z, 500)
    assert area_on_map(summit) > 0  # anticlockwise around a summit
    [hollow] = lines_of(2000 - z, 1500)
    assert area_on_map(hollow) < 0  # clockwise around a hollow
    [line] = lines_of(grid_of(lambda x, y: 10 * x, rows=6, cols=20), 95)  # rises to the east
    assert not is_ring(line) and np.allclose(line[:, 0], 9.5)
    assert line[0, 1] == 0 and line[-1, 1] == 5  # runs south, the higher ground on its left


def test_nothing_is_traced_where_the_level_is_never_crossed():
    z = grid_of(cone)
    assert lines_of(z, 1200) == [] and lines_of(np.zeros((5, 5)), 250) == []
    assert lines_of(np.full((1, 7), 500.0), 250) == [] and lines_of(np.full((7, 1), 500.0), 250) == []


def test_a_node_without_data_opens_the_ring_around_it():
    z = grid_of(cone)
    valid = np.ones(z.shape, bool)
    valid[49, 75] = False  # on the ring of 500 m, radius 25 px
    [line] = lines_of(z, 500, valid)
    assert not is_ring(line)
    for end in (line[0], line[-1]):
        assert np.hypot(end[0] - 75, end[1] - 49) <= np.sqrt(2)  # stops at the cells beside the gap


def test_a_node_exactly_at_the_level_counts_as_above_it():
    z = np.array([[0.0, 0, 0], [0, 250, 0], [0, 0, 0]])
    [ring] = lines_of(z, 250)
    assert is_ring(ring) and np.allclose(ring, [1, 1])  # collapses onto the node: dropped later as too short
    assert lines_of(z, 250.5) == []


# ---------------------------------------------------------------- saddles

SADDLE = np.array([[300.0, 100.0], [100.0, 300.0]])  # higher corners top-left and bottom-right; centre 200 m
CORNERS = {"top-left": (0, 0), "top-right": (1, 0), "bottom-right": (1, 1), "bottom-left": (0, 1)}


def cut_off(lines):
    """Corner that each line cuts off from the 2 x 2 cell, by the nearest corner to its midpoint."""
    names = []
    for line in lines:
        mid = line.mean(axis=0)
        names.append(min(CORNERS, key=lambda k: np.hypot(*(mid - CORNERS[k]))))
    return sorted(names)


@pytest.mark.parametrize("z", [SADDLE, np.fliplr(SADDLE)], ids=["case 10", "case 5"])
def test_a_saddle_is_decided_by_the_mean_of_its_corners(z):
    high = sorted(k for k, (x, y) in CORNERS.items() if z[y, x] > 200)
    low = sorted(set(CORNERS) - set(high))
    assert cut_off(lines_of(z, 250)) == high  # centre below the level: the higher corners stay apart
    assert cut_off(lines_of(z, 150)) == low  # centre above: they join, the lower corners stay apart
    assert cut_off(lines_of(z, 200)) == low  # centre exactly at the level counts as above, like a node


def test_each_crossing_of_a_saddle_belongs_to_one_segment():
    for level in (150, 250):
        starts, ends = contours.segments(SADDLE, np.ones((2, 2), bool), level)
        assert len(starts) == 2 and sorted([*starts, *ends]) == [0, 1, 2, 3]


def test_saddle_segments_by_edge():
    # edge ids of a single cell: 0 top, 1 bottom, 2 left, 3 right
    starts, ends = contours.segments(SADDLE, np.ones((2, 2), bool), 250)
    assert sorted(zip(starts.tolist(), ends.tolist())) == [(2, 0), (3, 1)]  # left->top, right->bottom
    starts, ends = contours.segments(SADDLE, np.ones((2, 2), bool), 150)
    assert sorted(zip(starts.tolist(), ends.tolist())) == [(2, 1), (3, 0)]  # left->bottom, right->top


# ---------------------------------------------------------------- joining

def canonical(chain):
    """A ring from its smallest id, so that rings compare whatever id they start from."""
    if chain[0] != chain[-1]:
        return tuple(chain)
    i = chain.index(min(chain))
    body = chain[:-1]
    body = body[i:] + body[:i]
    return (*body, body[0])


def test_segments_join_into_open_lines_and_closed_rings_whatever_their_order():
    starts, ends = np.array([11, 2, 12, 1, 10, 7]), np.array([12, 3, 10, 2, 11, 8])
    chains = contours.join(starts, ends)
    assert sorted(map(canonical, chains)) == [(1, 2, 3), (7, 8), (10, 11, 12, 10)]
    assert contours.join(np.zeros(0, int), np.zeros(0, int)) == []


@pytest.mark.parametrize("starts, ends", [([1, 1], [2, 3]), ([1, 2], [3, 3])])
def test_joining_refuses_an_edge_used_twice_in_the_same_direction(starts, ends):
    with pytest.raises(ValueError, match="more than one segment"):
        contours.join(np.array(starts), np.array(ends))


def test_segments_of_neighbouring_cells_join_into_one_line_per_ring():
    z = grid_of(cone)
    starts, ends = contours.segments(z, np.ones(z.shape, bool), 500)
    assert len(starts) > 100
    [chain] = contours.join(starts, ends)
    assert chain[0] == chain[-1] and len(chain) == len(starts) + 1


# ---------------------------------------------------------------- Douglas-Peucker and length

KINKED = np.array([[0, 0], [1, 0.1], [2, -0.1], [3, 5], [4, 6], [5, 7]], float)


def test_douglas_peucker_keeps_the_points_farther_than_the_tolerance():
    assert contours.simplify(KINKED, 0.5).tolist() == [[0, 0], [2, -0.1], [3, 5], [5, 7]]
    assert contours.simplify(KINKED, 0.1).tolist() == [[0, 0], [1, 0.1], [2, -0.1], [3, 5], [5, 7]]
    assert contours.simplify(KINKED, 100).tolist() == [[0, 0], [5, 7]]


def test_douglas_peucker_drops_collinear_points_and_leaves_short_lines_alone():
    straight = np.column_stack([np.arange(10.0), 2 * np.arange(10.0)])
    assert contours.simplify(straight, 0).tolist() == [[0, 0], [9, 18]]  # exactly on the chord: distance 0
    assert contours.simplify(KINKED[:2], 5).tolist() == KINKED[:2].tolist()


def test_douglas_peucker_measures_to_the_segment_not_to_its_line():
    hairpin = np.array([[0, 0], [5, 0], [10, 0], [2, 0]], float)  # doubles back past its end, on the same line
    assert contours.simplify(hairpin, 0.5).tolist() == [[0, 0], [10, 0], [2, 0]]


def test_every_dropped_point_stays_within_the_tolerance_of_the_simplified_line():
    walk = np.cumsum(np.random.default_rng(7).normal(0, 1, (500, 2)), axis=0)
    simple = contours.simplify(walk, 1.5)
    assert 2 < len(simple) < 400 and np.array_equal(simple[[0, -1]], walk[[0, -1]])
    assert distance_to_polyline(walk, simple).max() <= 1.5 + 1e-9
    assert all(any(np.array_equal(p, q) for q in walk) for p in simple)  # only original points


def test_a_simplified_ring_stays_closed_and_keeps_at_least_a_triangle():
    angle = np.linspace(0, 2 * np.pi, 65)
    circle = np.column_stack([10 * np.cos(angle), 10 * np.sin(angle)])
    circle[-1] = circle[0]
    simple = contours.simplify(circle, 0.5)
    assert is_ring(simple) and 8 < len(simple) < 65
    assert distance_to_polyline(circle, simple).max() <= 0.5 + 1e-9
    thin = np.column_stack([10 * np.cos(angle), 0.2 * np.sin(angle)])
    thin[-1] = thin[0]
    sliver = contours.simplify(thin, 1)
    assert is_ring(sliver) and len(sliver) == 4 and abs(area_on_map(sliver)) > 0


@pytest.mark.parametrize("tolerance", [-1, -0.5, float("nan")])
def test_douglas_peucker_refuses_a_negative_tolerance(tolerance):
    with pytest.raises(ValueError, match="0 or more"):
        contours.simplify(KINKED, tolerance)


def test_length_adds_up_the_segments():
    assert contours.length(np.array([[0, 0], [3, 4], [3, 5]], float)) == 6
    assert contours.length(np.array([[1, 1]], float)) == 0


# ---------------------------------------------------------------- Web Mercator

@pytest.mark.parametrize("tile", [source.Tile(0, 0, 0), source.Tile(8, 66, 117), source.Tile(10, 258, 470)])
def test_pixel_positions_fall_on_the_edges_of_their_tile(tile):
    west, south, east, north = source.tile_bounds(tile)
    x = np.array([tile.x, tile.x + 1]) * 256
    y = np.array([tile.y + 1, tile.y]) * 256
    lon, lat = contours.pixel_to_lonlat(x, y, tile.z)
    assert np.allclose(lon, [west, east], rtol=0, atol=1e-9) and np.allclose(lat, [south, north], rtol=0, atol=1e-9)


def test_degrees_and_pixels_convert_both_ways():
    lon, lat = np.array([-87.2, -83.13, 0, -97]), np.array([14.1, 15.92, 0, 23])
    x, y = contours.lonlat_to_pixel(lon, lat, 8)
    assert np.allclose(contours.pixel_to_lonlat(x, y, 8), (lon, lat), rtol=0, atol=1e-9)
    for i in range(len(lon)):
        assert source.tile_at(lon[i], lat[i], 8)[1:] == (int(x[i] // 256), int(y[i] // 256))
    assert np.allclose(contours.pixel_to_lonlat(np.array([128.0]), np.array([128.0]), 0), ([0], [0]))
