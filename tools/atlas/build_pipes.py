"""Build public/atlas/data/pipes.bin: an invented water network under the real streets.

  python3 tools/atlas/build_pipes.py /tmp/atlas-data

Every street gets a pipe sized by its class. Bends in a street (junctions with
only two pipes of the same kind) are merged. Format: engine/src/lib.rs, parse().
"""
import collections, math, pathlib, struct, sys
import numpy as np, pyarrow.parquet as pq, shapely

LON, LAT = -84.41, 33.795
KX, KY = 111320 * math.cos(math.radians(LAT)), 110900
BOX = (-84.42, 33.735, -84.355, 33.815)
SIZE = {'motorway': .6, 'trunk': .6, 'primary': .6, 'secondary': .4, 'tertiary': .3, 'unclassified': .2, 'residential': .15}

node, xy, edges = {}, [], []
for s in pq.read_table(pathlib.Path(sys.argv[1]) / 'seg.parquet').to_pylist():
    if s['subtype'] != 'road' or s['class'] not in SIZE:
        continue
    c = np.array(shapely.from_wkb(s['geometry']).coords)[:, :2]
    if not (BOX[0] < c[:, 0].mean() < BOX[2] and BOX[1] < c[:, 1].mean() < BOX[3]):
        continue
    m = np.stack([(c[:, 0] - LON) * KX, (c[:, 1] - LAT) * KY], 1)
    d = np.r_[0, np.cumsum(np.hypot(*np.diff(m, axis=0).T))]
    one = 0
    for a in s['access_restrictions'] or []:
        w = a.get('when') or {}
        if a.get('access_type') == 'denied' and w.get('heading') and not w.get('mode') and not w.get('during'):
            one = 1 if w['heading'] == 'backward' else -1
    ids = []
    for k in sorted(s['connectors'], key=lambda k: k['at']):
        if k['connector_id'] not in node:
            node[k['connector_id']] = len(xy)
            xy.append([round(float(np.interp(k['at'] * d[-1], d, m[:, i])), 1) for i in (0, 1)])
        ids.append((node[k['connector_id']], k['at']))
    for (a, p), (b, r) in zip(ids, ids[1:]):
        if a != b and r > p:
            edges.append([a, b, round((r - p) * d[-1], 1), s['class'], one, True])

# Keep the largest connected part.
root = list(range(len(xy)))
def find(i):
    while root[i] != i:
        root[i] = root[root[i]]
        i = root[i]
    return i
for e in edges:
    root[find(e[0])] = find(e[1])
main = collections.Counter(find(i) for i in range(len(xy))).most_common(1)[0][0]
keep = {o: n for n, o in enumerate(i for i in range(len(xy)) if find(i) == main)}
xy = [xy[i] for i in keep]
edges = [[keep[e[0]], keep[e[1]], *e[2:]] for e in edges if e[0] in keep]

at = [[] for _ in xy]
for i, e in enumerate(edges):
    at[e[0]].append(i)
    at[e[1]].append(i)
for v in range(len(xy)):
    live = [i for i in at[v] if edges[i][5]]
    if len(live) != 2 or live[0] == live[1]:
        continue
    p, q = (edges[i] for i in live)
    a, b = (p[1] if p[0] == v else p[0]), (q[1] if q[0] == v else q[0])
    dp, dq = p[4] * (1 if p[1] == v else -1), q[4] * (1 if q[0] == v else -1)
    if p[3] != q[3] or a == b or dp != dq:
        continue
    p[5] = q[5] = False
    edges.append([a, b, p[2] + q[2], p[3], dp, True])
    at[a].append(len(edges) - 1)
    at[b].append(len(edges) - 1)

new = {}
rows = [(new.setdefault(e[0], len(new)), new.setdefault(e[1], len(new)), e[2], .62 * SIZE[e[3]]) for e in edges if e[5] and e[0] != e[1]]
order = sorted(new, key=new.get)
out = pathlib.Path(__file__).parents[2] / 'public/atlas/data/pipes.bin'
out.write_bytes(struct.pack('<II', len(new), len(rows)) + b''.join(struct.pack('<ff', *xy[v]) for v in order) + b''.join(struct.pack('<HHff', *r) for r in rows))
print(len(new), 'junctions', len(rows), 'pipes')
