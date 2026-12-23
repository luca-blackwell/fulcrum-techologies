"""Build roads.bin, the main roads and a first guess of who drives where, and counts.bin,
what the government counted on them. Also names.json: what streets and neighborhoods are called.

  python3 tools/atlas/build_roads.py /tmp/atlas-data atlanta

The first guess follows the real buildings: the more floor space near a corner, the more
trips start and end there. That includes buildings beyond the map: without them the streets
near its edge look emptier than they are. Highways crossing the edge bring in traffic from
outside. engine/examples/calibrate.rs then changes the trips until the streets carry what
was counted. Format: engine/src/roads.rs, parse().
"""
import json, pathlib, struct, sys
import numpy as np, pyarrow.parquet as pq, shapely
from cities import CITIES, wide
from streets import CITY, KX, KY, LAT, LON, OUT, graph, renumber

LANES = {'motorway': (4, 1950, 95), 'trunk': (2, 900, 65), 'primary': (2, 800, 55), 'secondary': (1, 750, 48), 'tertiary': (1, 650, 42)}  # each way, cars an hour per lane, km/h
RAMP = (1, 1500, 55)
RUSH = {0: 0.07, 1: 0.085}  # share of a day's cars in the busiest hour where nobody measured it: highways, streets
U = 0.5  # metres per stored unit
ZONES = 120
TRIPS = 100_000  # first guess of cars in the busiest hour
src, WIDE = sys.argv[1], wide(CITY)
xy, edges = graph(src, LANES, WIDE)

# A highway is two one-way roads, and each is a dead end where the map stops. Join them
# there, or its through traffic would have to come in by the side streets.
into, out = [[] for _ in xy], [[] for _ in xy]
for e in edges:
    for v, w in [(e.a, e.b)] * (e.oneway >= 0) + [(e.b, e.a)] * (e.oneway <= 0):
        out[v].append(None if e.ramp else e.kind)
        into[w].append(None if e.ramp else e.kind)
starts = [v for v in range(len(xy)) if not into[v] and out[v]]
same = {}
for v in range(len(xy)):
    if any(into[v]) and not out[v]:
        w = min((w for w in starts if w not in same and set(out[w]) & set(into[v]) - {None}), key=lambda w: np.hypot(xy[v][0] - xy[w][0], xy[v][1] - xy[w][1]), default=None)
        if w is not None and np.hypot(xy[v][0] - xy[w][0], xy[v][1] - xy[w][1]) < 250:
            same[w] = v
joined = {tuple(xy[v]) for v in same.values()}
edges = [e._replace(a=same.get(e.a, e.a), b=same.get(e.b, e.b)) for e in edges]

# Keep corners you can both reach and leave.
def reach(start, fwd):
    out = [[] for _ in xy]
    for e in edges:
        if e.oneway >= 0:
            out[e.a if fwd else e.b].append(e.b if fwd else e.a)
        if e.oneway <= 0:
            out[e.b if fwd else e.a].append(e.a if fwd else e.b)
    seen, todo = {start}, [start]
    while todo:
        for w in out[todo.pop()]:
            if w not in seen:
                seen.add(w)
                todo.append(w)
    return seen
best = max((reach(e.a, True) & reach(e.a, False) for e in edges[::len(edges) // 12]), key=len)
xy, edges = renumber(xy, [e for e in edges if e.a in best and e.b in best])

pts = np.array(xy)
pull = np.zeros(len(xy))
for b in pq.read_table(pathlib.Path(src) / 'around.parquet').to_pylist():
    g = shapely.from_wkb(b['geometry'])
    c = np.array([(g.centroid.x - LON) * KX, (g.centroid.y - LAT) * KY])
    pull[np.argmin(((pts - c) ** 2).sum(1))] += g.area * KX * KY * (b['height'] or 5)
pull /= pull.sum()
edge = {'motorway': .035, 'trunk': .012, 'primary': .006, 'secondary': .003}
ends = np.zeros(len(xy), int)
for e in edges:
    ends[e.a] += 1
    ends[e.b] += 1
lo, hi = [np.array([(b[0] - LON) * KX, (b[1] - LAT) * KY]) for b in (WIDE[:2], WIDE[2:])]
gates = {}
for e in edges:
    for v in (e.a, e.b):
        if min(*(pts[v] - lo), *(hi - pts[v])) < (700 if e.kind == 'motorway' else 350) and ends[v] < 3 and e.kind in edge and not e.ramp:
            gates[v] = max(gates.get(v, 0), edge[e.kind])
picked = [v for v in range(len(xy)) if tuple(xy[v]) in joined]
for v in picked:
    gates.setdefault(v, edge['motorway'])
    pull[v] += gates[v]
for v in sorted(gates, key=lambda v: -gates[v]):  # one gate per crossing
    if all(np.hypot(*(pts[v] - pts[w])) > 400 for w in picked):
        picked.append(v)
        pull[v] += gates[v]

zones = list(picked)
near = np.full(len(xy), np.inf)
for v in zones:
    near = np.minimum(near, np.hypot(*(pts - pts[v]).T))
busy = np.argsort(-pull, kind='stable')[:len(xy) // 3 + 1]
while len(zones) < min(ZONES, len(busy)):  # each as far as possible from the others
    v = int(busy[np.argmax(near[busy])])
    zones.append(v)
    near = np.minimum(near, np.hypot(*(pts - pts[v]).T))
apart = np.hypot(*(pts[:, None] - pts[zones][None]).transpose(2, 0, 1))
weight = np.bincount(apart.argmin(1), pull, len(zones))
trips = weight[:, None] * weight[None] * np.exp(-apart[zones] / 7000)
np.fill_diagonal(trips, 0)
trips *= TRIPS / trips.sum()

# Which counted stretch runs along each road.
counted, where = [], []
for r in json.loads((pathlib.Path(src) / 'counts.json').read_text()):
    if r['f_system'] == 7 or r['facility_type'] not in (1, 2, 4):
        continue  # small streets are mostly estimates
    for line in r['lines']:
        if len(line) > 1:
            counted.append(r)
            where.append(shapely.LineString([((x - LON) * KX, (y - LAT) * KY) for x, y, *_ in line]))
tree = shapely.STRtree(where)


def heading(line, d):
    a, b = line.interpolate(max(0, d - 12)), line.interpolate(min(line.length, d + 12))
    return np.arctan2(b.y - a.y, b.x - a.x)


def official(e):
    """Which counted stretch fits most of a road, or None."""
    line = shapely.LineString(e.line)
    votes = {}
    steps = max(3, int(line.length / 40))
    for d in np.linspace(0, line.length, steps + 2)[1:-1]:
        p, h, best = line.interpolate(d), heading(line, d), None
        for i in tree.query(p.buffer(60 if e.kind == 'motorway' and not e.ramp else 28)):
            r = counted[i]
            if (r['facility_type'] == 4) != e.ramp or (e.kind == 'motorway' and not e.ramp) != (r['f_system'] <= 2 and r['facility_type'] in (1, 2)):
                continue
            off = where[i].distance(p)
            if abs(np.sin(heading(where[i], where[i].project(p)) - h)) < 0.4 and (best is None or off < best[0]):
                best = (off, i)
        if best:
            votes[best[1]] = votes.get(best[1], 0) + 1
    if votes and sum(votes.values()) > steps / 2:
        return max(votes, key=votes.get)


highways = [e for e in edges if e.kind == 'motorway' and not e.ramp]


def shared(e, i):
    """Whether one count covers several highway roads side by side, such as express and local
    lanes. Nobody says how the cars split, so such a count can't be used for either. The same goes
    for a highway drawn as one line for both directions: those lanes turn around during the day."""
    if e.kind != 'motorway' or e.ramp:
        return False
    along = lambda f: [where[i].project(shapely.Point(f.line[k])) for k in (0, -1)]
    way = lambda f, d: np.sign(d[1] - d[0]) * f.oneway
    mine, middle = along(e), shapely.LineString(e.line).interpolate(.5, normalized=True)
    beside = sum(1 for f in highways if min(d := along(f)) < sum(mine) / 2 < max(d) and way(f, d) == way(e, mine)
                 and shapely.LineString(f.line).distance(middle) < 90)
    return e.oneway == 0 or beside > 1


rows, targets, kinds = [], [], list(LANES)
for e in edges:
    line = np.round(np.array(shapely.LineString(e.line).simplify(2).coords) / U).astype(int)
    assert len(line) < 256 and abs(line).max() < 32768
    lanes, each, speed = RAMP if e.ramp else LANES[e.kind]
    hour = 0
    i = official(e)
    r = None if i is None or 'Reversible' in e.name or shared(e, i) else counted[i]
    if r:
        share = (r['k_factor'] or 0) / 100
        share = share if 0.05 < share < 0.13 else RUSH[int(r['f_system'] > 2)]
        both = r['facility_type'] == 2
        if not (e.oneway == 0 and not both):
            hour = r['aadt'] * share / (2 if both and e.oneway else 1)
        if r['through_lanes']:
            lanes = max(1, round(r['through_lanes'] / (2 if both else 1)))
    if hour > 1.3 * lanes * each * (1 if e.oneway else 2):
        hour = 0  # no road this size carries that: the count belongs to one beside it
    targets.append(hour)
    rows.append(struct.pack('<HHBbBBHHf', e.a, e.b, kinds.index(e.kind), e.oneway, len(line), min(lanes, 9) | (128 if e.ramp else 0), lanes * each, round(e.speed or speed), e.length)
                + struct.pack(f'<{line.size}h', *line.ravel()))
(OUT / 'roads.bin').write_bytes(struct.pack('<III', len(xy), len(rows), len(zones)) + pts.astype('<f4').tobytes() + b''.join(rows)
    + np.array(zones, '<u2').tobytes() + struct.pack('<f', 1.0) + trips.astype('<f4').tobytes() + bytes(2 * len(rows)))  # the last part is for calibrate
km = lambda pick: round(sum(e.length for e, t in zip(edges, targets) if pick(e, t)) / 1000)
print(len(same), 'highway ends joined;', len(xy), 'corners', len(rows), 'roads', len(picked), 'gates', (OUT / 'roads.bin').stat().st_size, 'bytes;', sum(t > 0 for t in targets), 'roads counted,', km(lambda e, t: t > 0), 'of', km(lambda e, t: True), 'km')

# Neighborhoods people know. The map also lists plazas and apartment blocks as neighborhoods.
hoods = {}
for r in pq.read_table(pathlib.Path(src) / 'hoods.parquet').to_pylist():
    name = (r['names'] or {}).get('primary')
    name = CITIES[CITY].get('full', {}).get(name, name)
    if name in CITIES[CITY]['hoods'] and name not in hoods:
        g = shapely.from_wkb(r['geometry']).centroid
        hoods[name] = [round((g.x - LON) * KX), round((g.y - LAT) * KY)]
streets = sorted({e.name for e in edges})
NAMELESS = 2**32 - 1
(pathlib.Path(src) / 'counts.bin').write_bytes(np.array(targets, '<f4').tobytes()
    + np.array([streets.index(e.name) if e.name else NAMELESS for e in edges], '<u4').tobytes())
(OUT / 'names.json').write_text(json.dumps({
    'streets': streets, 'road': [streets.index(e.name) for e in edges],
    'hoods': [[n, *hoods[n]] for n in sorted(hoods)]}, separators=(',', ':'), ensure_ascii=False))
print(len(streets), 'street names', sum(not e.name for e in edges), 'roads without one', len(hoods), 'neighborhoods, missing', sorted(set(CITIES[CITY]['hoods']) - set(hoods)))
