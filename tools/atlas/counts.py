"""Download official traffic counts (US DOT, Highway Performance Monitoring System 2024).

  python3 tools/atlas/counts.py /tmp/atlas-data atlanta

counts.json: one entry per stretch of road, with its line, cars a day, share of them in
the busiest hour, lanes, and whether it is one way.
"""
import json, pathlib, sys, urllib.parse, urllib.request
from cities import CITIES, wide

FIELDS = 'f_system,facility_type,through_lanes,aadt,k_factor,dir_factor,speed_limit,number_signals'


def ask(state, box, start):
    q = {'where': 'aadt>0', 'geometry': ','.join(map(str, box)), 'geometryType': 'esriGeometryEnvelope', 'inSR': 4326, 'outSR': 4326,
         'outFields': FIELDS, 'returnGeometry': 'true', 'f': 'json', 'resultOffset': start, 'resultRecordCount': 1000, 'orderByFields': 'objectid'}
    url = f'https://geo.dot.gov/server/rest/services/Hosted/HPMS_FULL_{state}_2024/FeatureServer/0/query?' + urllib.parse.urlencode(q)
    with urllib.request.urlopen(url, timeout=90) as r:
        d = json.load(r)
    if 'error' in d:
        raise SystemExit(d['error'])
    return d['features']


if __name__ == '__main__':
    out, city = pathlib.Path(sys.argv[1]), sys.argv[2]
    rows = []
    for state in CITIES[city]['states']:
        start = 0
        while page := ask(state, wide(city), start):
            start += len(page)
            rows += [{**f['attributes'], 'lines': f['geometry']['paths']} for f in page if f.get('geometry')]
    (out / 'counts.json').write_text(json.dumps(rows))
    print(city, len(rows), 'counted stretches')
