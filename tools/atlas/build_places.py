"""Build public/atlas/data/places.bin and transit.json: train stations, car parks, hospitals.

  python3 tools/atlas/build_places.py /tmp/atlas-data

places.bin is what the engine reads (engine/src/places.rs): u32 stations, u32 car
parks, u32 hospitals, then f32 x,y per station; f32 x,y, spaces per car park;
f32 x,y per hospital. transit.json has the station names and train lines, for drawing.
"""
import json, pathlib, struct, sys
import numpy as np, pyarrow.parquet as pq, shapely
from shapely.ops import linemerge, unary_union
from streets import KX, KY, LAT, LON

SPACE = 32  # square metres per car, driving lanes included
HOSPITALS = ['Grady Health System', 'Emory University Hospital Midtown', 'Piedmont Atlanta Hospital']  # with an emergency room
src = pathlib.Path(sys.argv[1])
rows = lambda f, **k: pq.read_table(src / f'{f}.parquet', **k).to_pylist()
name = lambda r: (r['names'] or {}).get('primary') or ''
metres = lambda c: np.stack([(np.asarray(c)[:, 0] - LON) * KX, (np.asarray(c)[:, 1] - LAT) * KY], 1)
centre = lambda g: metres([(g.centroid.x, g.centroid.y)])[0].round(1).tolist()

stations, lots = [], []
for r in rows('infra'):
    g = shapely.from_wkb(r['geometry'])
    if r['class'] == 'subway_station':
        stations.append((name(r).replace(' Transit Station', '').replace('/Reynoldstown', ''), centre(g)))
    if r['class'] == 'parking' and g.area:
        spaces = int(g.area * KX * KY / SPACE)
        if spaces >= 15:
            lots.append((*centre(g), spaces))
stations.sort()
lots.sort()
land = {name(r): shapely.from_wkb(r['geometry']) for r in rows('land') if r['class'] == 'hospital'}
hospitals = [centre(land[h]) for h in HOSPITALS]

tracks = [shapely.LineString(metres(shapely.from_wkb(r['geometry']).coords)) for r in rows('seg', columns=['geometry', 'subtype', 'class']) if r['class'] == 'subway']
near = shapely.box(-2200, -8500, 7000, 4500)
merged = linemerge(unary_union([t for t in tracks if t.intersects(near)]))
lines = [np.asarray(l.simplify(8).coords).round().astype(int).tolist() for l in merged.geoms if l.length > 250]

out = pathlib.Path(__file__).parents[2] / 'public/atlas/data'
(out / 'places.bin').write_bytes(struct.pack('<III', len(stations), len(lots), len(hospitals))
    + b''.join(struct.pack('<ff', *p) for _, p in stations) + b''.join(struct.pack('<fff', *l) for l in lots)
    + b''.join(struct.pack('<ff', *h) for h in hospitals))
(out / 'transit.json').write_text(json.dumps({'stations': [n for n, _ in stations], 'lines': lines}, separators=(',', ':')))
print(len(stations), 'stations', len(lots), 'car parks', sum(l[2] for l in lots), 'spaces', len(lines), 'track pieces', [f'{h:.0f}' for p in hospitals for h in p])
