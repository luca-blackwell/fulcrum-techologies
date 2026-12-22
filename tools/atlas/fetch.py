"""Download a city's streets, buildings, stations, car parks and hospitals from Overture Maps (public S3).

  python3 tools/atlas/fetch.py /tmp/atlas-data atlanta
"""
import os, pathlib, sys
from urllib.parse import urlparse
from cities import box, wide
import pyarrow.compute as pc, pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.parquet as pq

RELEASE = 'overturemaps-us-west-2/release/2026-12-16.0/'
out, city = pathlib.Path(sys.argv[1]), sys.argv[2]
out.mkdir(parents=True, exist_ok=True)
opts = {'anonymous': True, 'region': 'us-west-2'}
proxy = urlparse(os.environ.get('HTTPS_PROXY', ''))
if proxy.hostname:
    opts['proxy_options'] = {'scheme': proxy.scheme, 'host': proxy.hostname, 'port': proxy.port}
s3 = fs.S3FileSystem(**opts)


def inside(w, s, e, n):
    b = lambda k: pc.field('bbox', k)
    return (b('xmin') < e) & (b('xmax') > w) & (b('ymin') < n) & (b('ymax') > s)


JOBS = {
    'seg': ('theme=transportation/type=segment/', ['geometry', 'class', 'subtype', 'connectors', 'speed_limits', 'names', 'access_restrictions', 'road_flags'], box(city, 9000)),
    'bld': ('theme=buildings/type=building/', ['geometry', 'height', 'num_floors'], box(city)),
    'around': ('theme=buildings/type=building/', ['geometry', 'height'], wide(city)),
    'hoods': ('theme=divisions/type=division/', ['geometry', 'names', 'subtype'], box(city, 3000)),
    'infra': ('theme=base/type=infrastructure/', ['geometry', 'class', 'names'], box(city, 1000)),
    'land': ('theme=base/type=land_use/', ['geometry', 'class', 'names'], box(city, 1000)),
    'water': ('theme=base/type=water/', ['geometry', 'class', 'subtype'], wide(city)),
}
for name, (path, columns, box) in JOBS.items():
    t = ds.dataset(RELEASE + path, filesystem=s3, format='parquet').to_table(columns=columns, filter=inside(*box))
    pq.write_table(t, out / f'{name}.parquet')
    print(name, t.num_rows)
