"""Turn Overture street segments into a clean graph, shared by both networks."""
import collections, pathlib, sys
import numpy as np, pyarrow.parquet as pq, shapely

from cities import CITIES, KY, box, kx

CITY = sys.argv[2]
LON, LAT, KX, BOX = CITIES[CITY]['lon'], CITIES[CITY]['lat'], kx(CITY), box(CITY)
OUT = pathlib.Path(__file__).parents[2] / 'public/atlas/data' / CITY
OUT.mkdir(parents=True, exist_ok=True)
Edge = collections.namedtuple('Edge', 'a b length kind oneway speed line name ramp')


def graph(src, kinds, box=BOX):
    """Largest connected part of the network, with plain bends merged away.

    oneway is 1 (a to b only), -1 (b to a only) or 0. line is the street's shape.
    ramp says whether it only links two others.
    """
    node, xy, edges = {}, [], []
    for s in pq.read_table(pathlib.Path(src) / 'seg.parquet').to_pylist():
        if s['subtype'] != 'road' or s['class'] not in kinds:
            continue
        c = np.array(shapely.from_wkb(s['geometry']).coords)[:, :2]
        if not (box[0] < c[:, 0].mean() < box[2] and box[1] < c[:, 1].mean() < box[3]):
            continue
        m = np.stack([(c[:, 0] - LON) * KX, (c[:, 1] - LAT) * KY], 1)
        d = np.r_[0, np.cumsum(np.hypot(*np.diff(m, axis=0).T))]
        one = 0
        for r in s['access_restrictions'] or []:
            w = r.get('when') or {}
            if r.get('access_type') == 'denied' and w.get('heading') and not w.get('mode') and not w.get('during'):
                one = 1 if w['heading'] == 'backward' else -1
        ramp = any('is_link' in f['values'] for f in s['road_flags'] or [])
        speed = next((v['max_speed']['value'] * (1.609 if v['max_speed']['unit'] == 'mph' else 1) for v in s['speed_limits'] or [] if v.get('max_speed')), 0)
        ids = []
        for k in sorted(s['connectors'], key=lambda k: k['at']):
            if k['connector_id'] not in node:
                node[k['connector_id']] = len(xy)
                xy.append([round(float(np.interp(k['at'] * d[-1], d, m[:, i])), 1) for i in (0, 1)])
            ids.append((node[k['connector_id']], k['at']))
        for (a, p), (b, q) in zip(ids, ids[1:]):
            if a != b and q > p:
                mid = m[(d > p * d[-1]) & (d < q * d[-1])]
                edges.append(Edge(a, b, round((q - p) * d[-1], 1), s['class'], one, speed, [xy[a], *mid.tolist(), xy[b]], (s['names'] or {}).get('primary') or '', ramp))

    root = list(range(len(xy)))
    def find(i):
        while root[i] != i:
            root[i] = root[root[i]]
            i = root[i]
        return i
    for e in edges:
        root[find(e.a)] = find(e.b)
    main = collections.Counter(find(i) for i in range(len(xy))).most_common(1)[0][0]
    keep = {o: n for n, o in enumerate(i for i in range(len(xy)) if find(i) == main)}
    xy = [xy[i] for i in keep]
    edges = [e._replace(a=keep[e.a], b=keep[e.b]) for e in edges if e.a in keep]

    at, live = [[] for _ in xy], [True] * len(edges)
    for i, e in enumerate(edges):
        at[e.a].append(i)
        at[e.b].append(i)
    for v in range(len(xy)):
        pair = [i for i in at[v] if live[i]]
        if len(pair) != 2 or pair[0] == pair[1]:
            continue
        p, q = (edges[i] for i in pair)
        a, b = (p.b if p.a == v else p.a), (q.b if q.a == v else q.a)
        dp, dq = p.oneway * (1 if p.b == v else -1), q.oneway * (1 if q.a == v else -1)
        if p.kind != q.kind or p.ramp != q.ramp or a == b or dp != dq:
            continue
        live[pair[0]] = live[pair[1]] = False
        line = (p.line if p.b == v else p.line[::-1]) + (q.line if q.a == v else q.line[::-1])[1:]
        edges.append(Edge(a, b, p.length + q.length, p.kind, dp, p.speed or q.speed, line, (p if p.name and (p.length >= q.length or not q.name) else q).name, p.ramp))
        live.append(True)
        at[a].append(len(edges) - 1)
        at[b].append(len(edges) - 1)
    return renumber(xy, [e for e, ok in zip(edges, live) if ok and e.a != e.b])


def renumber(xy, edges):
    new = {}
    edges = [e._replace(a=new.setdefault(e.a, len(new)), b=new.setdefault(e.b, len(new))) for e in edges]
    return [xy[v] for v in new], edges
