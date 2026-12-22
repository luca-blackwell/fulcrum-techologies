"""Build public/atlas/data/roads.bin: the main roads, and how much each corner attracts.
Also names.json: what the streets and neighborhoods are called.

  python3 tools/atlas/build_roads.py /tmp/atlas-data

Trips are invented, but they follow the real buildings: the more floor space near
a corner, the more trips start and end there. That includes buildings beyond the
map: without them the streets near its edge look emptier than they are. Highways crossing the edge of the
map bring in traffic from outside. Format: engine/src/roads.rs, parse().
"""
import json, pathlib, struct, sys
import numpy as np, pyarrow.parquet as pq, shapely
from streets import BOX, KX, KY, LAT, LON, graph, renumber

LANES = {'motorway': (8000, 95), 'trunk': (3000, 65), 'primary': (1800, 55), 'secondary': (1100, 48), 'tertiary': (700, 42)}  # vehicles/h, km/h
U = 0.5  # metres per stored unit
M = 0.022
WIDE = (BOX[0] - M, BOX[1] - M, BOX[2] + M, BOX[3] + M)
src = sys.argv[1]
xy, edges = graph(src, LANES, WIDE)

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
edge = {'motorway': .035, 'trunk': .012, 'primary': .006}
ends = np.zeros(len(xy), int)
for e in edges:
    ends[e.a] += 1
    ends[e.b] += 1
lo, hi = [np.array([(b[0] - LON) * KX, (b[1] - LAT) * KY]) for b in (WIDE[:2], WIDE[2:])]
gates = {}
for e in edges:
    for v in (e.a, e.b):
        if min(*(pts[v] - lo), *(hi - pts[v])) < 700 and e.kind in edge:
            gates[v] = max(gates.get(v, 0), edge[e.kind])
picked = []
for v in sorted(gates, key=lambda v: -gates[v]):  # one gate per crossing
    if all(np.hypot(*(pts[v] - pts[w])) > 900 for w in picked):
        picked.append(v)
        pull[v] += gates[v]

rows = []
for e in edges:
    line = np.round(np.array(shapely.LineString(e.line).simplify(2).coords) / U).astype(int)
    assert len(line) < 256 and abs(line).max() < 32768
    cap, speed = LANES[e.kind]
    rows.append(struct.pack('<HHBbBxHHf', e.a, e.b, list(LANES).index(e.kind), e.oneway, len(line), cap, round(e.speed or speed), e.length)
                + struct.pack(f'<{line.size}h', *line.ravel()))
out = pathlib.Path(__file__).parents[2] / 'public/atlas/data/roads.bin'
out.write_bytes(struct.pack('<II', len(xy), len(rows)) + b''.join(struct.pack('<fff', *p, w) for p, w in zip(xy, pull)) + b''.join(rows))
print(len(xy), 'corners', len(rows), 'roads', len(picked), 'gates', out.stat().st_size, 'bytes')

# Neighborhoods people know. The map also lists plazas and apartment blocks as neighborhoods.
HOODS = """Midtown;Old Fourth Ward;Sweet Auburn;Five Points;South Downtown;Castleberry Hill;Vine City;English Avenue;Home Park;Atlantic Station
Ansley Park;Virginia Highland;Inman Park;Cabbagetown;Reynoldstown;Little Five Points;Atlanta University Center;West End;Mechanicsville;Summerhill
Grove Park;Bankhead;Buckhead;Lindbergh;Brookwood Hills;Howell Station;Pittsburgh;Peoplestown;East Atlanta Village;Edgewood;Druid Hills;Hotel District""".replace('\n', ';').split(';')
FULL = {'English Ave.': 'English Avenue'}
hoods = {}
for r in pq.read_table(pathlib.Path(src) / 'hoods.parquet').to_pylist():
    name = FULL.get(r['names']['primary'], r['names']['primary'])
    if name in HOODS and name not in hoods:
        g = shapely.from_wkb(r['geometry']).centroid
        hoods[name] = [round((g.x - LON) * KX), round((g.y - LAT) * KY)]
streets = sorted({e.name for e in edges})
(out.parent / 'names.json').write_text(json.dumps({
    'streets': streets, 'road': [streets.index(e.name) for e in edges],
    'hoods': [[n, *hoods[n]] for n in sorted(hoods)]}, separators=(',', ':'), ensure_ascii=False))
print(len(streets), 'street names', sum(not e.name for e in edges), 'roads without one', len(hoods), 'neighborhoods', sorted(set(HOODS) - set(hoods)))
