"""Aerial photos of Austin for the live map. Public domain: USGS National Map (NAIP).

    pip install pillow; python aerial.py /tmp/tiles ../../public/corva/map

Two pictures: the whole map, and downtown four times sharper. `scene.js` lays them
on the ground, so the corners below must match AERIAL there (metres, as in net.js).
"""
import io, math, os, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image, ImageEnhance

LON, LAT = -97.7575, 30.305; KX, KY = 111320 * math.cos(math.radians(LAT)), 110860
URL = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{y}/{x}"
VIEWS = {"aerial": (-12320, -15140, 12320, 15140, 15, 4096), "aerial-core": (-1600, -7200, 3800, -900, 16, 3000)}
cache, out = sys.argv[1:3]; os.makedirs(cache, exist_ok=True)


def tile(z, x, y):
    f = f"{cache}/{z}-{x}-{y}.jpg"
    if not os.path.exists(f):
        data = urllib.request.urlopen(URL.format(z=z, x=x, y=y), timeout=60).read()
        with open(f, "wb") as h: h.write(data)
    return Image.open(f).convert("RGB")


def world(x, y, z):   # metres on the map to pixels in the web tile grid
    lon, lat = LON + x / KX, math.radians(LAT + y / KY); n = 256 * 2 ** z
    return (lon + 180) / 360 * n, (1 - math.asinh(math.tan(lat)) / math.pi) / 2 * n


for name, (x0, y0, x1, y1, z, tall) in VIEWS.items():
    l, b = world(x0, y0, z); r, t = world(x1, y1, z); X = range(int(l // 256), int(r // 256) + 1); Y = range(int(t // 256), int(b // 256) + 1)
    im = Image.new("RGB", (len(X) * 256, len(Y) * 256)); jobs = [(i, j) for i in X for j in Y]
    with ThreadPoolExecutor(8) as pool:
        for (i, j), a in zip(jobs, pool.map(lambda p: tile(z, *p), jobs)): im.paste(a, ((i - X[0]) * 256, (j - Y[0]) * 256))
    im = im.crop((int(l) - X[0] * 256, int(t) - Y[0] * 256, int(r) - X[0] * 256, int(b) - Y[0] * 256)).resize((round(tall * (x1 - x0) / (y1 - y0)), tall), Image.LANCZOS)
    im.save(f"{out}/{name}.webp", quality=58, method=6); print(name, im.size, os.path.getsize(f"{out}/{name}.webp") // 1000, "kB")
    if name == "aerial": im.resize((im.width // 2, tall // 2), Image.LANCZOS).save(f"{out}/aerial-small.webp", quality=60, method=6)
