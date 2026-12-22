"""Build places.bin and transit.json: train stations, car parks, hospitals.

  python3 tools/atlas/build_places.py /tmp/atlas-data atlanta

places.bin is what the engine reads (engine/src/places.rs): u32 stations, u32 car
parks, u32 hospitals, u32 traffic lights, u32 waters, then f32 x,y per station; f32 x,y, spaces
per car park; f32 x,y per hospital; f32 x,y per traffic
light; per lake or river u16 points, then i16 x,y in metres. transit.json has the station names and train lines, for drawing.
"""
import json, pathlib, struct, sys
import numpy as np, pyarrow.parquet as pq, shapely
from shapely.ops import linemerge, unary_union
from cities import CITIES
from streets import CITY, KX, KY, LAT, LON, OUT
from waters import waters

SPACE = 32  # square metres per car, driving lanes included
HOSPITALS = CITIES[CITY]['hospitals']  # with an emergency room
STATION = CITIES[CITY].get('station', ['subway_station'])
RAIL = CITIES[CITY].get('rail', ['subway'])
src = pathlib.Path(sys.argv[1])
rows = lambda f, **k: pq.read_table(src / f'{f}.parquet', **k).to_pylist()
name = lambda r: (r['names'] or {}).get('primary') or ''
metres = lambda c: np.stack([(np.asarray(c)[:, 0] - LON) * KX, (np.asarray(c)[:, 1] - LAT) * KY], 1)
centre = lambda g: metres([(g.centroid.x, g.centroid.y)])[0].round(1).tolist()

stations, lots, lights = [], [], []
for r in rows('infra'):
    g = shapely.from_wkb(r['geometry'])
    if r['class'] in STATION and name(r):
        stations.append((name(r).replace(' Transit Station', '').replace('/Reynoldstown', ''), centre(g)))
    if r['class'] == 'traffic_signals':
        lights.append(centre(g))
    if r['class'] == 'parking' and g.area:
        spaces = int(g.area * KX * KY / SPACE)
        if spaces >= 15:
            lots.append((*centre(g), spaces))
stations = sorted({n: (n, p) for n, p in sorted(stations, reverse=True) if 'Plaza' not in n}.values())
lots.sort()
land = {name(r): shapely.from_wkb(r['geometry']) for f in ('infra', 'land') for r in rows(f) if name(r) in HOSPITALS}
hospitals = [centre(land[h]) for h in HOSPITALS]

tracks = [shapely.LineString(metres(shapely.from_wkb(r['geometry']).coords)) for r in rows('seg', columns=['geometry', 'subtype', 'class']) if r['class'] in RAIL]
near = shapely.box(-2200, -8500, 7000, 4500)
merged = linemerge(unary_union([t for t in tracks if t.intersects(near)]))
lines = [np.asarray(l.simplify(8).coords).round().astype(int).tolist() for l in merged.geoms if l.length > 250]

waters = waters(src)
(OUT / 'places.bin').write_bytes(struct.pack('<IIIII', len(stations), len(lots), len(hospitals), len(lights), len(waters))
    + b''.join(struct.pack('<ff', *p) for _, p in stations) + b''.join(struct.pack('<fff', *l) for l in lots)
    + b''.join(struct.pack('<ff', *h) for h in hospitals + sorted(lights))
    + b''.join(struct.pack('<H', len(w)) + w.tobytes() for w in waters))
(OUT / 'transit.json').write_text(json.dumps({'stations': [n for n, _ in stations], 'lines': lines}, separators=(',', ':')))
print(len(stations), 'stations', len(lots), 'car parks', sum(l[2] for l in lots), 'spaces', len(lines), 'track pieces', len(lights), 'traffic lights', len(waters), 'waters', [f'{h:.0f}' for p in hospitals for h in p])
