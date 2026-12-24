"""Turn the downloads into the two files the live map reads.

  python3 tools/corva-map/build.py /tmp/atx

roads.gz    the street network: junctions, one-way rules, speeds, names and shapes. The page
            draws it and finds routes in it.
city.gz     water, parks and downtown buildings with their heights.
Metres east and north of the middle of the map, stored in steps of half a metre.
"""
import gzip, json, math, pathlib, struct, sys
from collections import defaultdict
import numpy as np, pyarrow.parquet as pq
from shapely import wkb
from shapely.geometry import box, Polygon
from shapely.ops import unary_union
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components

src = pathlib.Path(sys.argv[1]); dst = pathlib.Path(__file__).parents[2] / 'public/corva/map'; dst.mkdir(exist_ok=True)
LON, LAT = -97.7575, 30.305
KX, KY = 111320 * math.cos(math.radians(LAT)), 110860
xy = lambda p: ((p[0] - LON) * KX, (p[1] - LAT) * KY)
AREA = box(*xy((-97.87, 30.182)), *xy((-97.645, 30.428)))
CLASS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street']
MPH = [62, 50, 38, 35, 32, 26, 25, 12]
rows = [r for r in pq.read_table(src / 'seg.parquet').to_pylist() if r['subtype'] == 'road' and r['class'] in CLASS]

edges, nodes = [], {}
ROUTE = [('35', 'I-35'), ('183', 'US-183'), ('290', 'US-290'), ('71', 'SH-71'), ('1', 'MoPac'), ('360', 'Loop 360')]
def route(refs, name):
    if 'Mopac' in name: return 'MoPac'
    return next((v for k, v in ROUTE if k in refs), name)
def limit(r, c, link):
    v = [s['max_speed']['value'] for s in r['speed_limits'] or [] if s['max_speed'] and s['max_speed']['unit'] == 'mph']
    v = max(v) if v else MPH[c]
    return min(v, 45) if link else v
for r in rows:
    c = CLASS.index(r['class']); pts = [xy(p) for p in wkb.loads(r['geometry']).coords]
    flags = {f for x in r['road_flags'] or [] for f in x['values']}; link = 'is_link' in flags
    deny = lambda x: x['access_type'] == 'denied' and not (x['when'] or {}).get('during')
    heads = {(x['when'] or {}).get('heading') for x in r['access_restrictions'] or [] if deny(x) and not (x['when'] or {}).get('using') and not (x['when'] or {}).get('recognized')}
    if None in heads and c > 4: continue
    # Vans do not pay for the express lanes.
    if 'Express Lanes' in ((r['names'] or {}).get('primary') or '') or any('Express' in (x.get('network') or '') for x in r['routes'] or []): continue
    one = 1 if 'backward' in heads else -1 if 'forward' in heads else 0
    name = (r['names'] or {}).get('primary') or ''
    refs = [x['ref'] for x in r['routes'] or [] if x.get('ref')]
    run = [0]
    for a, b in zip(pts, pts[1:]): run.append(run[-1] + math.dist(a, b))
    if run[-1] < 0.5: continue
    def cut(t):
        s = t * run[-1]
        for i in range(1, len(run)):
            if run[i] >= s - 1e-6:
                f = (s - run[i - 1]) / max(run[i] - run[i - 1], 1e-9); return i, tuple(pts[i - 1][k] + (pts[i][k] - pts[i - 1][k]) * f for k in (0, 1))
        return len(run) - 1, pts[-1]
    cs = sorted({(x['at'], x['connector_id']) for x in r['connectors']})
    for (t0, a), (t1, b) in zip(cs, cs[1:]):
        i, p = cut(t0); j, q = cut(t1); mid = pts[i:j] if t0 > 0 else pts[1:j]
        shape = [p] + [m for m in mid if math.dist(m, p) > .3 and math.dist(m, q) > .3] + [q]
        if one == -1: a, b, shape = b, a, shape[::-1]
        if not (AREA.contains_properly(Polygon.from_bounds(*shape[0], shape[0][0] + .1, shape[0][1] + .1)) and AREA.contains_properly(Polygon.from_bounds(*shape[-1], shape[-1][0] + .1, shape[-1][1] + .1))): continue
        nodes.setdefault(a, shape[0]); nodes.setdefault(b, shape[-1])
        edges.append([a, b, shape, c, link, limit(r, c, link), one != 0, route(refs, name) if c < 2 else name, ''])
print('raw', len(edges), len(nodes))

# Keep the part where every place can reach every other one.
def biggest(edges):
    idx = {k: i for i, k in enumerate({n for e in edges for n in e[:2]})}
    f = [idx[e[0]] for e in edges] + [idx[e[1]] for e in edges if not e[6]]; t = [idx[e[1]] for e in edges] + [idx[e[0]] for e in edges if not e[6]]
    _, lab = connected_components(csr_matrix((np.ones(len(f)), (f, t)), (len(idx), len(idx))), connection='strong')
    big = np.bincount(lab).argmax(); return [e for e in edges if lab[idx[e[0]]] == big and lab[idx[e[1]]] == big]
edges = biggest(edges)

# Join pieces where nothing meets.
changed = True
while changed:
    changed = False; at = defaultdict(list)
    for i, e in enumerate(edges):
        if e: at[e[0]].append(i); at[e[1]].append(i)
    for n, l in at.items():
        if len(l) != 2 or l[0] == l[1]: continue
        a, b = edges[l[0]], edges[l[1]]
        if not a or not b or a[3:7] != b[3:7] or a[7] != b[7] or a[8] != b[8]: continue
        if a[6]:
            if a[1] != n: a, b = b, a
            if a[1] != n or b[0] != n: continue
        else:
            if a[1] != n: a = [a[1], a[0], a[2][::-1], *a[3:]]
            if b[0] != n: b = [b[1], b[0], b[2][::-1], *b[3:]]
        if a[0] == b[1] or a[0] == n or b[1] == n: continue
        edges[l[0]] = [a[0], b[1], a[2] + b[2][1:], *a[3:]]; edges[l[1]] = None
        changed = True
    edges = [e for e in edges if e]

def thin(p, tol):
    if len(p) < 3: return p
    a, b = np.array(p[0]), np.array(p[-1]); d = b - a; L = np.hypot(*d); q = np.array(p[1:-1]) - a
    off = np.abs(d[0] * q[:, 1] - d[1] * q[:, 0]) / L if L > 1e-6 else np.hypot(q[:, 0], q[:, 1]); k = int(off.argmax())
    return [p[0], p[-1]] if off[k] < tol else thin(p[:k + 2], tol)[:-1] + thin(p[k + 1:], tol)
# Side streets first in the file's order of importance, so the page can stop early.
edges.sort(key=lambda e: (e[3], e[4])); used = {}
for e in edges:
    for n in e[:2]: used.setdefault(n, len(used))
names = {'': 0}
half = lambda v: int(round(v * 2))
out = bytearray(); N = len(used)
pos = [None] * N
for e in edges: pos[used[e[0]]] = e[2][0]; pos[used[e[1]]] = e[2][-1]
head, geo = [], bytearray()
for a, b, p, c, link, mph, one, name, ref in edges:
    full = sum(math.dist(u, v) for u, v in zip(p, p[1:])); p = thin(p, 1.2 if c < 5 else 2.0)
    label = name; k = names.setdefault(label, len(names))
    mid = p[1:-1]; assert len(mid) < 1000
    head.append((used[a], used[b], c | (16 if link else 0) | (32 if one else 0), min(255, int(mph)), k, min(65535, round(full)), len(mid)))
    x, y = map(half, pos[used[a]])
    for m in mid: u, v = map(half, m); geo += struct.pack('<hh', u - x, v - y); x, y = u, v
nm = json.dumps(list(names), ensure_ascii=False, separators=(',', ':')).encode()
def cols(t, k): return np.array([h[k] for h in head], t).tobytes()
P = np.array([[half(p[0]), half(p[1])] for p in pos], '<i2')
body = b'CRV1' + struct.pack('<IIII', N, len(head), len(geo) // 4, len(nm)) + P[:, 0].tobytes() + P[:, 1].tobytes()
body += cols('<u4', 0) + cols('<u4', 1) + cols('<u2', 4) + cols('<u2', 5) + cols('<u2', 6) + bytes(geo) + cols('u1', 2) + cols('u1', 3) + nm
(dst / 'roads.gz').write_bytes(gzip.compress(body, 9, mtime=0))
print('roads', N, len(head), len(body), 'gz', len(gzip.compress(body)))

def polys(g):
    if g.is_empty: return []
    return [g] if g.geom_type == 'Polygon' else [x for y in getattr(g, 'geoms', []) for x in polys(y)]
def area(file, ok, least, tol):
    got = []
    for r in pq.read_table(src / file).to_pylist():
        if not ok(r): continue
        g = wkb.loads(r['geometry'])
        if g.geom_type not in ('Polygon', 'MultiPolygon'): continue
        for p in polys(g): got.append(Polygon([xy(q) for q in p.exterior.coords], [[xy(q) for q in h.coords] for h in p.interiors]).buffer(0))
    u = unary_union(got).intersection(AREA.buffer(1500)); return [p.simplify(tol) for p in polys(u) if p.area > least]
water = area('water.parquet', lambda r: r['class'] in ('river', 'water', 'lake', 'reservoir', 'pond'), 9000, 5)
parks = area('land.parquet', lambda r: r['class'] in ('park', 'golf_course', 'cemetery', 'nature_reserve', 'recreation_ground', 'dog_park') or r['subtype'] in ('protected',), 15000, 7)
blds = []
for r in pq.read_table(src / 'bld.parquet').to_pylist():
    h = r['height'] or (r['num_floors'] or 0) * 3.6
    for p in polys(wkb.loads(r['geometry'])):
        q = Polygon([xy(v) for v in p.exterior.coords]).buffer(0)
        for s in polys(q):
            if s.area > 170 and (h >= 6 or s.area > 600): blds.append((s.simplify(1.4), max(h, 5)))
def ring(c):
    c = list(c)[:-1]; b = struct.pack('<H', len(c))
    return b + b''.join(struct.pack('<hh', *[max(-32767, min(32767, half(v))) for v in q]) for q in c)
b = bytearray(b'CTY1')
for group in (water, parks):
    b += struct.pack('<H', len(group))
    for p in group: b += struct.pack('<H', 1 + len(p.interiors)) + ring(p.exterior.coords) + b''.join(ring(i.coords) for i in p.interiors)
b += struct.pack('<H', len(blds))
for p, h in blds: b += struct.pack('<H', round(h)) + ring(p.exterior.coords)
(dst / 'city.gz').write_bytes(gzip.compress(bytes(b), 9, mtime=0))
print('water', len(water), 'parks', len(parks), 'buildings', len(blds), 'tallest', max(h for _, h in blds), len(b), 'gz', len(gzip.compress(bytes(b))))
