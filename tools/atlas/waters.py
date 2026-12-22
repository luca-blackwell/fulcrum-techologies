"""Outlines of the lakes and rivers around a city, for the engine and for drawing."""
import pathlib
import numpy as np, pyarrow.parquet as pq, shapely
from cities import KY, wide
from streets import CITY, KX, LAT, LON

SMALLEST = 8000  # square metres


def waters(src):
    out, box = [], shapely.box(*wide(CITY))
    wet = [shapely.from_wkb(r['geometry']) for r in pq.read_table(pathlib.Path(src) / 'water.parquet').to_pylist() if r['class'] != 'swimming_pool']
    # Rivers and the lake come in overlapping pieces.
    one = shapely.union_all([g.buffer(0).intersection(box) for g in wet if 'Polygon' in g.geom_type])
    for p in getattr(one, 'geoms', [one]):
        if p.geom_type != 'Polygon' or p.area * KX * KY < SMALLEST:
            continue
        c = np.asarray(p.exterior.coords)[:, :2]
        ring = shapely.Polygon(np.stack([(c[:, 0] - LON) * KX, (c[:, 1] - LAT) * KY], 1)).simplify(6)
        if ring.geom_type == 'Polygon' and 3 < len(ring.exterior.coords) < 3000:
            out.append(np.round(ring.exterior.coords).astype('<i2')[:-1])
    return sorted(out, key=lambda w: (-len(w), *w[0].tolist()))
