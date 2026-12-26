#!/usr/bin/env python3
"""Downloads the aerial photos and the heights for Sentinel's 3D map.

    python3 tools/sentinel-ground/fetch.py <work folder>     (needs pillow)

Photos: USGS Imagery Only, from the National Map (public domain).
Heights: Terrain Tiles on AWS (3DEP and SRTM data).
"""
import pathlib, sys, urllib.request
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

WORK = pathlib.Path(sys.argv[1]); X, Y = 654, 1586   # the map is 3 x 3 tiles at zoom 12
PHOTO = "https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile"
HEIGHT = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium"


def get(url, to):
    if to.exists(): return
    to.parent.mkdir(parents=True, exist_ok=True)
    for last in (False, False, True):
        try: to.write_bytes(urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "sentinel-demo"}), timeout=30).read()); return
        except OSError:
            if last: raise


def sheet(zoom, i0, j0, n, name):
    """n x n photo tiles, glued into one picture."""
    f = lambda i, j: WORK / f"z{zoom}/{i0 + i}_{j0 + j}.jpg"
    with ThreadPoolExecutor(12) as pool: list(pool.map(lambda a: get(f"{PHOTO}/{zoom}/{j0 + a[1]}/{i0 + a[0]}", f(*a)), [(i, j) for i in range(n) for j in range(n)]))
    im = Image.new("RGB", (n * 256, n * 256))
    for i in range(n):
        for j in range(n): im.paste(Image.open(f(i, j)).convert("RGB"), (i * 256, j * 256))
    im.save(WORK / name, compress_level=1)


sheet(15, X * 8, Y * 8, 24, "photo.png")              # the whole map
sheet(16, X * 16 + 10, Y * 16 + 23, 8, "coast.png")   # sharper, around the power plant
with ThreadPoolExecutor(12) as pool: list(pool.map(lambda a: get(f"{HEIGHT}/14/{X * 4 + a[0]}/{Y * 4 + a[1]}.png", WORK / f"height/{a[0]}_{a[1]}.png"), [(i, j) for i in range(12) for j in range(12)]))
