#!/usr/bin/env python3
"""Zonal statistics of a small gridded sample for one country polygon, four aggregation methods.

Usage:
  python -I gci_zonal.py SAMPLE.npz BOUNDARY_SPEC OUT.json
  BOUNDARY_SPEC = geojson:/path/file.geojson   |   ne:/path/ne_10m_admin_0_countries.zip:ADM0_A3

Grid assumptions (checked at run time): regular lon/lat grid, WGS84 degrees, cell CENTRES in
`lat`/`lon`, so each cell spans centre +/- half cell size.

Methods (all use only cells with VALID data; missing = NaN or |value|>=1e19):
  M1 centre-in-polygon, unweighted mean
  M2 all-touched (any overlap with polygon), unweighted mean
  M3 exact area-weighted: weight = (fraction of the cell inside the polygon) x (spherical cell area)
  M4 centre-in-polygon, weighted by spherical cell area only (isolates the latitude effect)

Also reported for M3: covered_valid_fraction = valid weighted area / total weighted area of the
polygon, i.e. the share of the country's area for which the product has valid data (REQ-AGG-002).
Cell area uses a sphere of radius 6371.0088 km: A = R^2 * dlon(rad) * |sin(lat_n) - sin(lat_s)|.
"""
import io
import json
import sys
import zipfile

import numpy as np
import shapefile  # pyshp
import shapely
from shapely.geometry import shape

R_KM = 6371.0088


def load_geometry(spec):
    kind, rest = spec.split(":", 1)
    if kind == "geojson":
        gj = json.load(open(rest))
        geoms = [shape(f["geometry"]) for f in gj["features"]]
        g = shapely.union_all(geoms) if len(geoms) > 1 else geoms[0]
        label = f"geojson:{rest.split('/')[-1]}"
    elif kind == "ne":
        path, code = rest.rsplit(":", 1)
        z = zipfile.ZipFile(path)
        base = [n for n in z.namelist() if n.endswith(".shp")][0][:-4]
        r = shapefile.Reader(shp=io.BytesIO(z.read(base + ".shp")), dbf=io.BytesIO(z.read(base + ".dbf")),
                             shx=io.BytesIO(z.read(base + ".shx")))
        names = [f[0] for f in r.fields[1:]]
        hit = [sr for sr in r.iterShapeRecords() if dict(zip(names, sr.record))["ADM0_A3"] == code]
        assert len(hit) == 1, f"expected 1 feature for {code}, got {len(hit)}"
        g = shape(hit[0].shape.__geo_interface__)
        label = f"naturalearth:{path.split('/')[-1]}:{code}"
    else:
        raise SystemExit("unknown boundary kind")
    if not g.is_valid:
        g = shapely.make_valid(g)
    return g, label


def wquantile(values, weights, q):
    o = np.argsort(values)
    v, w = values[o], weights[o]
    c = np.cumsum(w) - 0.5 * w
    return float(np.interp(q * w.sum(), c, v))


def main(npz_path, bspec, out):
    z = np.load(npz_path, allow_pickle=False)
    data, lat, lon = z["data"].astype("float64"), z["lat"], z["lon"]
    meta = json.loads(str(z["meta"]))
    dlon, dlat = abs(lon[1] - lon[0]), abs(lat[1] - lat[0])
    geom, blabel = load_geometry(bspec)
    minx, miny, maxx, maxy = geom.bounds
    assert lon.min() - dlon / 2 <= minx and lon.max() + dlon / 2 >= maxx, "window does not cover polygon in lon"
    assert lat.min() - dlat / 2 <= miny and lat.max() + dlat / 2 >= maxy, "window does not cover polygon in lat"

    LON, LAT = np.meshgrid(lon, lat)
    lo, la = LON.ravel(), LAT.ravel()
    cells = shapely.box(lo - dlon / 2, la - dlat / 2, lo + dlon / 2, la + dlat / 2)
    shapely.prepare(geom)
    centre_in = shapely.contains_xy(geom, lo, la)
    touched = shapely.intersects(geom, cells)
    inside = shapely.contains(geom, cells)
    frac = np.zeros(lo.size)
    frac[inside] = 1.0
    partial = touched & ~inside
    frac[partial] = shapely.area(shapely.intersection(geom, cells[partial])) / (dlon * dlat)
    area_km2 = (R_KM ** 2) * np.radians(dlon) * np.abs(
        np.sin(np.radians(la + dlat / 2)) - np.sin(np.radians(la - dlat / 2)))
    w_exact = frac * area_km2
    w_centre = centre_in * area_km2

    fill = meta["fill_value"]
    res = dict(boundary=blabel, sample=npz_path.split("/")[-1], variable=meta["variable"],
               cell_deg=[dlon, dlat], n_cells_window=int(lo.size),
               n_cells_centre_in=int(centre_in.sum()), n_cells_touched=int(touched.sum()),
               n_cells_fully_inside=int(inside.sum()), n_cells_partial=int(partial.sum()),
               polygon_area_km2_from_cells=float(w_exact.sum()),
               partial_cells_share_of_area=float(w_exact[partial].sum() / w_exact.sum()),
               dates={})
    for t, date in enumerate(meta["dates_read"]):
        v = data[t].ravel()
        bad = np.isnan(v)
        if fill is not None and not np.isnan(fill):
            bad |= (v == fill) | (np.abs(v) >= 1e19)
        v = np.where(bad, np.nan, v * meta["scale_factor"] + meta["add_offset"])
        ok = ~bad
        d = {}
        m = centre_in & ok
        d["M1_centre_unweighted"] = dict(mean=float(v[m].mean()), n=int(m.sum()))
        m = touched & ok
        d["M2_all_touched_unweighted"] = dict(mean=float(v[m].mean()), n=int(m.sum()))
        wv = w_exact * ok
        d["M3_exact_area_weighted"] = dict(
            mean=float((wv[ok] * v[ok]).sum() / wv.sum()), n=int((wv > 0).sum()),
            covered_valid_fraction=float(wv.sum() / w_exact.sum()),
            valid_area_km2=float(wv.sum()),
            p10=wquantile(v[wv > 0], wv[wv > 0], 0.10), p50=wquantile(v[wv > 0], wv[wv > 0], 0.50),
            p90=wquantile(v[wv > 0], wv[wv > 0], 0.90),
            min=float(v[wv > 0].min()), max=float(v[wv > 0].max()),
            share_le_minus1=float(wv[(v <= -1) & (wv > 0)].sum() / wv.sum()),
            share_le_minus2=float(wv[(v <= -2) & (wv > 0)].sum() / wv.sum()))
        wc = w_centre * ok
        d["M4_centre_area_weighted"] = dict(mean=float((wc[ok] * v[ok]).sum() / wc.sum()), n=int((wc > 0).sum()))
        res["dates"][date] = d
    json.dump(res, open(out, "w"), indent=1)
    print(f"{res['variable']} | {blabel} | cells: centre-in={res['n_cells_centre_in']} touched={res['n_cells_touched']} "
          f"inside={res['n_cells_fully_inside']} partial={res['n_cells_partial']} | area from cells = "
          f"{res['polygon_area_km2_from_cells']:.0f} km2 | partial-cell share of area = {100*res['partial_cells_share_of_area']:.1f}%")
    for date, d in res["dates"].items():
        m3 = d["M3_exact_area_weighted"]
        print(f"  {date}  M1={d['M1_centre_unweighted']['mean']:+.3f}  M2={d['M2_all_touched_unweighted']['mean']:+.3f}  "
              f"M3={m3['mean']:+.3f}  M4={d['M4_centre_area_weighted']['mean']:+.3f}  | valid area {100*m3['covered_valid_fraction']:.1f}%")


if __name__ == "__main__":
    main(*sys.argv[1:4])
