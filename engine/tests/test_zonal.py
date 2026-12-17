"""Aggregation (M3) checked against hand calculations. Code verification, not a scientific result."""
import math

import numpy as np
import pytest
import shapely

from gci_engine.zonal import Grid, classify, inside_fraction, mask_missing, region_record

R = 6371.0088


def _cell_area(lat_c, d=1.0):
    return R * R * math.radians(d) * abs(math.sin(math.radians(lat_c + d / 2)) - math.sin(math.radians(lat_c - d / 2)))


@pytest.fixture
def grid4():
    return Grid(lat=[3.5, 2.5, 1.5, 0.5], lon=[0.5, 1.5, 2.5, 3.5])


def test_hand_calculated_square_matches_validated_script(grid4):
    """Same case as gci_synthetic_test.py (docs/09 appendix D)."""
    v = np.arange(16, dtype="float64").reshape(4, 4) + 1.0
    v[1, 1] = np.nan
    poly = shapely.box(0.6, 0.6, 2.6, 2.6)
    frac = inside_fraction(grid4, poly)
    rec = region_record(v.ravel(), frac * grid4.area_km2)

    fx = np.array([0.4, 1.0, 0.6, 0.0])
    fy = np.array([0.0, 0.6, 1.0, 0.4])
    area = np.array([_cell_area(la) for la in (3.5, 2.5, 1.5, 0.5)])
    f2 = np.outer(fy, fx)
    ok = ~np.isnan(v)
    w = f2 * area[:, None]
    exp_mean = (w * ok * np.nan_to_num(v)).sum() / (w * ok).sum()
    exp_cover = (w * ok).sum() / w.sum()

    assert np.allclose(frac.reshape(4, 4), f2, atol=1e-12)
    assert rec["mean"] == pytest.approx(exp_mean, abs=1e-9)
    assert rec["mean"] == pytest.approx(10.353656394206338, abs=1e-9)  # stored output of the validated script
    assert rec["valid_area_fraction"] == pytest.approx(exp_cover, abs=1e-12)
    assert ((frac > 0) & (frac < 1)).sum() == 8 and (frac == 1).sum() == 1


def test_polygon_smaller_than_one_cell(grid4):
    v = np.arange(16, dtype="float64") + 1.0
    poly = shapely.box(1.2, 2.2, 1.4, 2.4)  # inside cell lon 1.5 / lat 2.5 -> row 1, col 1 -> value 6
    frac = inside_fraction(grid4, poly)
    rec = region_record(v, frac * grid4.area_km2)
    assert rec["mean"] == pytest.approx(6.0)
    assert frac.sum() == pytest.approx(0.04)
    assert rec["min"] == rec["max"] == 6.0


def test_island_multipolygon(grid4):
    v = np.arange(16, dtype="float64") + 1.0
    a, b = shapely.box(0.1, 3.1, 0.3, 3.3), shapely.box(3.1, 0.1, 3.6, 0.6)  # cells (0,0)=1 and (3,3)=16
    frac = inside_fraction(grid4, shapely.MultiPolygon([a, b]))
    w = frac * grid4.area_km2
    rec = region_record(v, w)
    wa, wb = 0.04 * _cell_area(3.5), 0.25 * _cell_area(0.5)
    assert rec["mean"] == pytest.approx((1 * wa + 16 * wb) / (wa + wb), abs=1e-9)


def test_all_missing_window_gives_nulls(grid4):
    v = np.full(16, np.nan)
    frac = inside_fraction(grid4, shapely.box(0.6, 0.6, 2.6, 2.6))
    rec = region_record(v, frac * grid4.area_km2)
    assert rec["mean"] is None and rec["min"] is None and rec["class_shares"] is None
    assert rec["valid_area_fraction"] == 0.0 and rec["valid_area_km2"] == 0.0


def test_partial_cell_with_missing_neighbour(grid4):
    v = np.zeros(16)
    v[5] = np.nan      # row 1 col 1: fully... partially inside, missing
    v[6] = -3.0        # row 1 col 2: partially inside, valid
    poly = shapely.box(1.5, 2.2, 2.4, 2.8)
    frac = inside_fraction(grid4, poly)
    rec = region_record(v, frac * grid4.area_km2)
    assert rec["mean"] == pytest.approx(-3.0)  # missing cell is excluded, never counted as zero
    assert 0 < rec["valid_area_fraction"] < 1
    assert rec["share_le_minus2"] == pytest.approx(1.0)


def test_classify_edges_follow_legend_convention():
    v = np.array([-2.0, -2.0001, -1.9999, -1.5, -1.0, -0.9999, 0.9999, 1.0, 1.5, 2.0, np.nan])
    assert classify(v).tolist() == [0, 0, 1, 1, 2, 3, 3, 4, 5, 6, -1]


def test_shares_are_consistent():
    rng = np.random.default_rng(0)
    v = rng.normal(0, 1.5, 500)
    w = rng.uniform(0.1, 1, 500)
    rec = region_record(v, w)
    assert sum(rec["class_shares"]) == pytest.approx(1.0)
    assert rec["share_le_minus1"] == pytest.approx(sum(rec["class_shares"][:3]))
    assert rec["share_le_minus2"] == pytest.approx(rec["class_shares"][0])


def test_mask_missing():
    raw = np.array([1.0, np.nan, 1e20, -9999.0, 2.0])
    out = mask_missing(raw, -9999.0, 2.0, 1.0)
    assert out[0] == 3.0 and out[4] == 5.0
    assert np.isnan(out[1:4]).all()


def test_grid_must_cover_region(grid4):
    with pytest.raises(ValueError):
        grid4.check_covers(shapely.box(-1, 0, 2, 2))
