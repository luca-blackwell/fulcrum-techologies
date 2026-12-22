"""Build public/atlas/data/pipes.bin: an invented water network under the real streets.

  python3 tools/atlas/build_pipes.py /tmp/atlas-data

Every street gets a pipe sized by its class. Format: engine/src/water.rs, parse().
"""
import pathlib, struct, sys
from streets import graph

SIZE = {'motorway': .6, 'trunk': .6, 'primary': .6, 'secondary': .4, 'tertiary': .3, 'unclassified': .2, 'residential': .15}
xy, edges = graph(sys.argv[1], SIZE)
out = pathlib.Path(__file__).parents[2] / 'public/atlas/data/pipes.bin'
out.write_bytes(struct.pack('<II', len(xy), len(edges))
                + b''.join(struct.pack('<ff', *p) for p in xy)
                + b''.join(struct.pack('<HHff', e.a, e.b, e.length, .62 * SIZE[e.kind]) for e in edges))
print(len(xy), 'junctions', len(edges), 'pipes')
