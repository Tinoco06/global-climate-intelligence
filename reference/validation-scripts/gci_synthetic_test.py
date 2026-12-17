#!/usr/bin/env python3
"""Code verification (NOT a scientific result): checks gci_zonal.py against a hand-calculated case.

Usage: python -I gci_synthetic_test.py
Writes only to /tmp/gci-test. Exits non-zero if any expected value does not match.

Synthetic setup: 4x4 grid of 1-degree cells (lon centres 0.5..3.5, lat centres 3.5..0.5), values 1..16,
one missing cell (NaN) inside the polygon, polygon = square lon 0.6..2.6, lat 0.6..2.6.
Per-axis overlap fractions: [0.4, 1.0, 0.6, 0.0]. Expected values are computed here WITHOUT shapely.
"""
import json
import math
import os
import subprocess
import sys

import numpy as np

os.makedirs("/tmp/gci-test", exist_ok=True)
lon = np.array([0.5, 1.5, 2.5, 3.5])
lat = np.array([3.5, 2.5, 1.5, 0.5])
v = np.arange(16, dtype="float64").reshape(4, 4) + 1.0
v[1, 1] = np.nan
meta = dict(variable="synthetic", fill_value=float("nan"), scale_factor=1.0, add_offset=0.0,
            dates_read=["T0"], cell_size_lon=1.0, cell_size_lat=1.0)
np.savez_compressed("/tmp/gci-test/syn.npz", data=v[None], lat=lat, lon=lon, days=np.array([0]),
                    meta=json.dumps(meta))
poly = {"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {}, "geometry": {
    "type": "Polygon", "coordinates": [[[0.6, 0.6], [2.6, 0.6], [2.6, 2.6], [0.6, 2.6], [0.6, 0.6]]]}}]}
json.dump(poly, open("/tmp/gci-test/sq.geojson", "w"))
out = subprocess.run([sys.executable, "-I", "/tmp/gci-scripts/gci_zonal.py", "/tmp/gci-test/syn.npz",
                      "geojson:/tmp/gci-test/sq.geojson", "/tmp/gci-test/syn_out.json"],
                     capture_output=True, text=True)
print(out.stdout or out.stderr)
res = json.load(open("/tmp/gci-test/syn_out.json"))
r = res["dates"]["T0"]

fx = np.array([0.4, 1.0, 0.6, 0.0])           # lon overlap fraction per column
fy = np.array([0.0, 0.6, 1.0, 0.4])           # lat overlap fraction per row
R = 6371.0088
area = np.array([R * R * math.radians(1) * abs(math.sin(math.radians(l + 0.5)) - math.sin(math.radians(l - 0.5)))
                 for l in lat])
frac = np.outer(fy, fx)
ok = ~np.isnan(v)
vv = np.nan_to_num(v)
cin = np.outer([0, 1, 1, 0], [0, 1, 1, 0]).astype(bool)
exp = dict(
    M1=v[cin & ok].mean(),
    M2=v[(frac > 0) & ok].mean(),
    M3=(frac * area[:, None] * ok * vv).sum() / (frac * area[:, None] * ok).sum(),
    M4=(cin * area[:, None] * ok * vv).sum() / (cin * area[:, None] * ok).sum(),
    cover=(frac * area[:, None] * ok).sum() / (frac * area[:, None]).sum())
got = dict(M1=r["M1_centre_unweighted"]["mean"], M2=r["M2_all_touched_unweighted"]["mean"],
           M3=r["M3_exact_area_weighted"]["mean"], M4=r["M4_centre_area_weighted"]["mean"],
           cover=r["M3_exact_area_weighted"]["covered_valid_fraction"])
allok = True
for k in exp:
    good = abs(exp[k] - got[k]) < 1e-9
    allok &= good
    print(f"{k:5s} expected={exp[k]:.10f} code={got[k]:.10f}  {'OK' if good else 'MISMATCH'}")
counts = (res["n_cells_centre_in"], res["n_cells_touched"], res["n_cells_fully_inside"], res["n_cells_partial"])
good = counts == (4, 9, 1, 8)
allok &= good
print("cells centre-in/touched/inside/partial:", counts, "expected (4, 9, 1, 8)", "OK" if good else "MISMATCH")
print("ALL SYNTHETIC CHECKS PASS" if allok else "SYNTHETIC CHECK FAILED")
sys.exit(0 if allok else 1)
