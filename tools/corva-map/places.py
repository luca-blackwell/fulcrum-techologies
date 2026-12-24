"""Where Corva and its made-up customers are. Each one gets a real Austin block that fits
the kind of business, and a house number that does not exist there, so nobody's real
address is used. Writes public/corva/js/places.js.

  python3 tools/corva-map/places.py /tmp/atx
"""
import json, pathlib, sys
import pyarrow.parquet as pq
from shapely import wkb

SITES = {
    'hq': 'East St Elmo Road 440',
    's0': 'Barton Springs Road 720;Domain Drive 11300',
    's1': 'Congress Avenue 810;East 6th Street 1640;South Lamar Boulevard 1740',
    's2': 'West Anderson Lane 2620',
    's3': 'South Congress Avenue 1540;West Anderson Lane 3310;Guadalupe Street 2420;South Lamar Boulevard 4120',
    's4': 'Balcones Drive 3810;Bee Cave Road 3120;Spicewood Springs Road 4110',
    's5': 'Burleson Road 4720',
    's6': 'Manor Road 3320;Menchaca Road 5310;Berkman Drive 6320;South Pleasant Valley Road 2130',
    's7': 'North Lamar Boulevard 1120;Burnet Road 8210;Barton Springs Road 1520;West 6th Street 1230',
    's8': 'Rio Grande Street 2320;East Riverside Drive 2430',
    's9': 'South 1st Street 1720;East Cesar Chavez Street 1430;Burnet Road 6720;East 6th Street 1230',
    's10': 'Metric Boulevard 10410',
    's11': 'North Lamar Boulevard 3720;South Congress Avenue 3930;Far West Boulevard 3420',
    's12': 'South Lamar Boulevard 1130;Airport Boulevard 6220;Aldrich Street 1920;Stonelake Boulevard 9730',
    's13': 'Medical Parkway 3930',
    's14': 'East 7th Street 2430;East 5th Street 1930;Webberville Road 2930;East 12th Street 1930',
    's15': 'West 5th Street 1330;Bee Cave Road 2930;Burnet Road 5430;South Congress Avenue 2230',
    's16': 'Congress Avenue 730;West 35th Street 3130;East 11th Street 1130;Barton Springs Road 2130',
    's17': 'San Jacinto Boulevard 430;East Riverside Drive 7030',
    's18': 'West 38th Street 1030;East Oltorf Street 2330',
    's19': 'Red River Street 4030;Menchaca Road 7130',
    's20': 'Burleson Road 7330;East St Elmo Road 4230;Kramer Lane 2130;Rutland Drive 1930',
    's21': 'Lake Austin Boulevard 2930;West Cesar Chavez Street 1730;South Pleasant Valley Road 530',
    's22': 'Shoal Creek Boulevard 7830;West Stassney Lane 1030;Mesa Drive 8130',
    's23': 'East 51st Street 2030',
    # For customers that a visitor adds.
    'new': 'East 6th Street 2210;South Congress Avenue 5530;North Lamar Boulevard 5530;Cameron Road 7130;Manor Road 2230;Burnet Road 7530;Montopolis Drive 1330;Guadalupe Street 4530',
}
SHORT = {'East': 'E', 'West': 'W', 'North': 'N', 'South': 'S', 'Street': 'St', 'Road': 'Rd', 'Boulevard': 'Blvd', 'Avenue': 'Ave', 'Drive': 'Dr', 'Lane': 'Ln', 'Parkway': 'Pkwy', 'Saint': 'St'}
short = lambda s: ' '.join(SHORT.get(w, w) if i in (0, len(s.split()) - 1) else w for i, w in enumerate(s.split()))
by = {}
for a in pq.read_table(pathlib.Path(sys.argv[1]) / 'addr.parquet').to_pylist():
    if a['street'] and a['number'] and a['number'].isdigit():
        p = wkb.loads(a['geometry']); by.setdefault(a['street'], []).append((int(a['number']), p.x, p.y, a['postcode']))
out = {}
for key, text in SITES.items():
    rows = []
    for item in text.split(';'):
        street, want = item.rsplit(' ', 1); want = int(want); have = sorted(by.get(street, []))
        if not have: print('no street', street, [s for s in by if street.split()[0] in s and street.split()[-1] in s][:8]); continue
        used = {h[0] for h in have}; near = sorted(have, key=lambda h: abs(h[0] - want))[:2]
        if abs(near[0][0] - want) > 160: print('far', item, near[0][0])
        base = near[0][0]; n = next(base + d for d in (2, 4, 6, 8, 10, 12, 14, 16, 18, 22, 26) if base + d not in used)
        _, x, y, z = near[0]
        if key == 'new' and item.startswith('East 6th Street'): n = 2210
        rows.append([f"{n} {short(street)}, Austin, TX {z}", round(x, 5), round(y, 5)])
    if key in ('hq', 'new'): out[key] = rows
    else:
        for i, r in enumerate(rows): out[f'{key}-{i}'] = r
P = pathlib.Path(__file__).parents[2] / 'public/corva/js/places.js'
hq, new = out.pop('hq')[0], out.pop('new')
body = '// Made by tools/corva-map/places.py. Real Austin blocks, house numbers that do not exist: [address, longitude, latitude].\n'
body += f'export const HQ = {json.dumps(hq)};\nexport const NEW = {json.dumps(new)};\nexport const PLACES = {{\n' + ''.join(f"  '{k}': {json.dumps(v)},\n" for k, v in out.items()) + '};\n'
P.write_text(body); print(body)
