"""Download Austin's streets, water, parks, tall buildings and addresses from Overture Maps (public S3, no key).

  python3 tools/corva-map/fetch.py /tmp/atx
"""
import os, pathlib, sys
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlparse
import pyarrow.compute as pc, pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.parquet as pq

RELEASE = 'overturemaps-us-west-2/release/2026-12-16.0/'
CITY = (-97.875, 30.180, -97.640, 30.430)   # west, south, east, north
DOWNTOWN = (-97.765, 30.243, -97.722, 30.292)
out = pathlib.Path(sys.argv[1])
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
    'seg': ('theme=transportation/type=segment/', ['geometry', 'class', 'subtype', 'connectors', 'speed_limits', 'names', 'routes', 'access_restrictions', 'road_flags'], CITY),
    'bld': ('theme=buildings/type=building/', ['geometry', 'height', 'num_floors'], DOWNTOWN),
    'water': ('theme=base/type=water/', ['geometry', 'class', 'subtype', 'names'], CITY),
    'land': ('theme=base/type=land_use/', ['geometry', 'class', 'subtype', 'names'], CITY),
    'addr': ('theme=addresses/type=address/', ['geometry', 'number', 'street', 'postcode'], CITY),
}


def get(item):
    name, (path, columns, box) = item
    t = ds.dataset(RELEASE + path, filesystem=s3, format='parquet').to_table(columns=columns, filter=inside(*box))
    pq.write_table(t, out / f'{name}.parquet')
    print(name, t.num_rows, flush=True)


wanted = sys.argv[2:] or list(JOBS)
with ThreadPoolExecutor(5) as pool:
    list(pool.map(get, [(k, JOBS[k]) for k in wanted]))
