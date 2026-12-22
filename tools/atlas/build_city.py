"""Build city.bin from Overture Maps (streets and buildings).

  pip install pyarrow shapely numpy
  python3 tools/atlas/fetch.py /tmp/atlas-data atlanta   # downloads the area
  python3 tools/atlas/build_city.py /tmp/atlas-data atlanta

city.bin is gzipped. Inside, little endian, 0.25 m units from the origin below:
  u32 buildings, then per building: u8 corners, u8 height (1.25 m steps),
      i16 x,y of the first corner, i16 dx,dy for the rest (counter-clockwise)
  u32 roads, then per road: u8 class (0 motorway .. 4 small), u8 points, same coordinates
  u32 waters, then per lake or river: u16 points, i16 x,y of each in whole metres
"""
import gzip, pathlib, struct, sys
import numpy as np, pyarrow.parquet as pq, shapely
from waters import waters
from streets import BOX, KX, KY, LAT, LON, OUT

src = pathlib.Path(sys.argv[1])
U = 0.25
CLASS = {'motorway': 0, 'trunk': 0, 'primary': 1, 'secondary': 2, 'tertiary': 3, 'residential': 4, 'unclassified': 4}


def metres(coords):
    c = np.asarray(coords)[:, :2]
    return np.stack([(c[:, 0] - LON) * KX, (c[:, 1] - LAT) * KY], 1)


def packed(points):
    q = np.round(np.asarray(points) / U).astype(int)
    d = np.vstack([q[:1], np.diff(q, axis=0)])
    return struct.pack(f'<{d.size}h', *d.ravel())


buildings = []
for b in pq.read_table(src / 'bld.parquet').to_pylist():
    g = shapely.from_wkb(b['geometry'])
    if g.geom_type != 'Polygon':
        g = max(g.geoms, key=lambda p: p.area)
    p = shapely.Polygon(metres(g.exterior.coords)).simplify(0.8)
    if p.geom_type != 'Polygon' or p.area < 40:
        continue
    ring = list(shapely.geometry.polygon.orient(p).exterior.coords)[:-1]
    if not 3 <= len(ring) <= 255:
        continue
    h = b['height'] or (b['num_floors'] or 1.5) * 3.5
    buildings.append((p.area, struct.pack('<BB', len(ring), min(255, max(2, round(h / 1.25)))) + packed(ring)))
buildings.sort(key=lambda t: -t[0])  # largest first, so slow machines can stop early

roads = []
for s in pq.read_table(src / 'seg.parquet').to_pylist():
    if s['class'] not in CLASS:
        continue
    c = shapely.from_wkb(s['geometry'])
    mid = np.asarray(c.coords).mean(0)
    if not (BOX[0] < mid[0] < BOX[2] and BOX[1] < mid[1] < BOX[3]):
        continue
    line = list(shapely.LineString(metres(c.coords)).simplify(1.0).coords)
    for i in range(0, len(line) - 1, 254):
        part = line[i:i + 255]
        roads.append(struct.pack('<BB', CLASS[s['class']], len(part)) + packed(part))

raw = struct.pack('<I', len(buildings)) + b''.join(b for _, b in buildings) + struct.pack('<I', len(roads)) + b''.join(roads)
wet = waters(src)
raw += struct.pack('<I', len(wet)) + b''.join(struct.pack('<H', len(w)) + w.tobytes() for w in wet)
out = OUT / 'city.bin'
out.write_bytes(gzip.compress(raw, 9, mtime=0))
print(len(buildings), 'buildings', len(roads), 'roads', len(wet), 'waters', len(raw), '->', out.stat().st_size, 'bytes')
