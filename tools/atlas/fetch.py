"""Download central Atlanta streets, buildings, stations, car parks and hospitals from Overture Maps (public S3).

  python3 tools/atlas/fetch.py /tmp/atlas-data
"""
import os, pathlib, sys
from urllib.parse import urlparse
import pyarrow.compute as pc, pyarrow.dataset as ds, pyarrow.fs as fs, pyarrow.parquet as pq

RELEASE = 'overturemaps-us-west-2/release/2026-12-16.0/'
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
    'seg': ('theme=transportation/type=segment/', ['geometry', 'class', 'subtype', 'connectors', 'speed_limits', 'names', 'access_restrictions'], (-84.62, 33.60, -84.20, 33.99)),
    'bld': ('theme=buildings/type=building/', ['geometry', 'height', 'num_floors'], (-84.42, 33.735, -84.355, 33.815)),
    'around': ('theme=buildings/type=building/', ['geometry', 'height'], (-84.442, 33.713, -84.333, 33.837)),
    'hoods': ('theme=divisions/type=division/', ['geometry', 'names', 'subtype'], (-84.45, 33.70, -84.32, 33.85)),
    'infra': ('theme=base/type=infrastructure/', ['geometry', 'class', 'names'], (-84.43, 33.725, -84.345, 33.825)),
    'land': ('theme=base/type=land_use/', ['geometry', 'class', 'names'], (-84.43, 33.725, -84.345, 33.825)),
}
for name, (path, columns, box) in JOBS.items():
    t = ds.dataset(RELEASE + path, filesystem=s3, format='parquet').to_table(columns=columns, filter=inside(*box))
    pq.write_table(t, out / f'{name}.parquet')
    print(name, t.num_rows)
