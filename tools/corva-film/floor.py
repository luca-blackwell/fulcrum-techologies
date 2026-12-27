"""Puts the eight machine photos on one concrete floor: public/corva/shop/floor.webp.

    python floor.py machines-folder ../../public/corva/shop

Every machine was photographed alone on plain concrete, from the same height. Its own
floor is measured at the edges of the photo and divided out, so what is left is the
machine with its real soft shadow, and that is laid on the new floor. PLACE matches POS
in js/shop/p-shop.js (the picture is 1000 x 440 there, twice that here).
"""
import sys, numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

src, out = sys.argv[1:3]; W, H, S = 2000, 880, 2; rng = np.random.default_rng(4)
# name: photo, middle x, middle y, width (in the page's units)
PLACE = {"plasma": ("plasma-1", 118, 208, 236), "brake": ("brake-4", 345, 100, 204), "spot": ("spot-3", 560, 98, 190), "insul": ("insul-1", 770, 104, 200),
         "roll": ("roll-1", 345, 330, 214), "seam": ("seam-1", 560, 332, 204), "paint": ("paint-1", 770, 322, 208), "pack": ("pack-1", 918, 212, 170)}

# What does not belong to a machine, as shapes on its photo: the wall and windows behind it. KEEP comes back on top.
WALL = {"plasma-1": [(0, 0), (704, 0), (704, 96), (440, 88), (0, 88)], "roll-1": [(330, 0), (704, 0), (704, 150), (560, 120), (330, 45)], "spot-3": [(0, 0), (200, 0), (0, 40)], "brake-4": [(0, 0), (520, 0), (440, 20), (210, 60), (110, 66), (84, 92), (0, 132)],
        "seam-1": [(0, 0), (203, 0), (203, 40), (0, 80)], "insul-1": [(0, 0), (704, 0), (704, 104), (460, 34), (250, 36), (60, 70), (0, 76)], "paint-1": [(0, 0), (704, 0), (704, 146), (440, 82), (400, 60), (330, 60), (0, 74)], "pack-1": [(0, 0), (225, 0), (0, 58)]}
KEEP = {"paint-1": [(333, 137), (333, 95), (340, 73), (354, 61), (381, 51), (427, 45), (446, 50), (462, 70), (474, 92), (476, 116), (468, 116), (464, 90), (446, 67), (446, 110), (414, 104), (412, 84), (380, 92), (374, 135)]}
# White on a light floor is hard to tell apart, so this one says where the machine is.
BODY = {"paint-1": [(150, 139), (305, 87), (549, 134), (528, 462), (393, 532), (168, 453)]}
# The cart moves, so it is cut out: the load, the plate, the wheels and what holds them.
CART = [[(73, 126), (153, 110), (382, 217), (379, 290), (386, 291), (385, 305), (285, 347), (278, 346), (67, 209), (67, 197), (76, 196)], [(93, 225), (110, 238), (104, 258), (96, 240)], [(229, 312), (250, 325), (249, 348), (236, 343)]]
WHEELS = [(98, 238, 127, 273), (232, 325, 270, 370), (325, 319, 344, 332)]


def noise(cell, amount, stretch=1):
    n = rng.normal(0, 1, (int(H / cell) + 2, int(W / cell / stretch) + 2)).astype(np.float32); n = np.asarray(Image.fromarray(n).resize((W, H), Image.BICUBIC)); return n * amount

yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
light = 176 - 16 * (yy / H - .2) + noise(260, 4.5) + noise(90, 3) + noise(28, 1.8) + noise(9, 1.4, 1.6) + noise(2, 1.6)
paint = Image.new("L", (W, H)); d = ImageDraw.Draw(paint)
for y in (400, 520): d.line([(430, y), (1650, y)], fill=255, width=7)                     # the aisle
for x in range(-600, W + 900, 420): d.line([(x + (x - 1000) * -.16, 0), (x + (x - 1000) * .22, H)], fill=0)
wear = np.clip(.72 + noise(5, .22) + noise(40, .16), 0, 1) * np.asarray(paint.filter(ImageFilter.GaussianBlur(.9)), np.float32) / 255
joint = Image.new("L", (W, H)); d = ImageDraw.Draw(joint)
for y in (62, 214, 392, 604, 852): d.line([(0, y), (W, y)], fill=150, width=2)
for x in range(-1000, W + 1100, 400): d.line([(1000 + (x - 1000) * .84, 0), (1000 + (x - 1000) * 1.2, H)], fill=150, width=2)
joint = np.asarray(joint.filter(ImageFilter.GaussianBlur(.8)), np.float32) / 255
sun = Image.new("L", (W // 4, H // 4)); d = ImageDraw.Draw(sun)
for x in (-200, 380, 960, 1540): d.polygon([(q / 4, r / 4) for q, r in [(x + 260, 0), (x + 480, 0), (x + 260, H), (x + 10, H)]], fill=255)
sun = np.asarray(sun.filter(ImageFilter.GaussianBlur(9)).resize((W, H), Image.BICUBIC), np.float32) / 255
floor = np.stack([light * 1.0, light * .995, light * .975], -1) * (1 - .34 * joint[..., None]) * (1 + sun[..., None] * np.array([.15, .13, .08], np.float32))
floor = floor * (1 - .8 * wear[..., None]) + np.array([214, 170, 52], np.float32) * (light[..., None] / 176) * .8 * wear[..., None]


def lift(name, wide):   # the machine and its shadow, as how much brighter or darker than its own floor
    im0 = Image.open(f"{src}/{name}.png").convert("RGB"); im = im0.resize((wide, round(im0.height * wide / im0.width)), Image.LANCZOS); a = np.asarray(im, np.float32); h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w]; u, v = x / w * 2 - 1, y / h * 2 - 1; F = np.stack([np.ones_like(u), u, v, u * v, u * u, v * v], -1); edge = (np.abs(u) > .9) | (np.abs(v) > .88); bg = np.empty_like(a)
    for c in range(3):
        m = edge.copy()
        for _ in range(4): k = np.linalg.lstsq(F[m], a[..., c][m], rcond=None)[0]; bg[..., c] = F @ k; m = edge & (np.abs(a[..., c] - bg[..., c]) < 14)
    e = np.minimum(np.minimum(x, w - 1 - x) / (w * .1), np.minimum(y, h - 1 - y) / (h * .1)); f = np.clip(e, 0, 1); f = (f * f * (3 - 2 * f))[..., None]
    r = a / np.maximum(bg, 30); flat = np.exp(-((r.mean(-1, keepdims=True) - 1) / .045) ** 2) * .75
    if name in WALL:
        m = Image.new("L", im0.size, 255); d = ImageDraw.Draw(m); d.polygon(WALL[name], fill=0); m = m.filter(ImageFilter.GaussianBlur(9)).point(lambda v: max(0, min(255, (v - 110) * 2)))
        if name in KEEP: q = Image.new("L", im0.size, 0); ImageDraw.Draw(q).polygon(KEEP[name], fill=255); m = ImageChops.lighter(m, q.filter(ImageFilter.GaussianBlur(1)))
        f = f * np.asarray(m.resize((w, h), Image.LANCZOS), np.float32)[..., None] / 255
        if name in KEEP: f = np.maximum(f, np.asarray(q.resize((w, h), Image.LANCZOS), np.float32)[..., None] / 255)
    body = np.zeros((h, w, 1), np.float32)
    if name in BODY: b = Image.new("L", im0.size, 0); ImageDraw.Draw(b).polygon(BODY[name], fill=255); body = np.asarray(b.filter(ImageFilter.GaussianBlur(1)).resize((w, h), Image.LANCZOS), np.float32)[..., None] / 255; flat = flat * (1 - body)
    return body, 1 + (r * (1 - flat) + flat - 1) * f


for name, (photo, cx, cy, wide) in sorted(PLACE.items(), key=lambda p: p[1][2]):
    body, r = lift(photo, wide * S); h, w = r.shape[:2]; x, y = round(cx * S - w / 2), round(cy * S - h / 2); x0, y0, x1, y1 = max(0, x), max(0, y), min(W, x + w), min(H, y + h); cut = np.s_[y0 - y:y1 - y, x0 - x:x1 - x]; r, body = r[cut], body[cut]
    here = floor[y0:y1, x0:x1]; solid = np.clip((np.abs(r - 1).max(-1, keepdims=True) - .3) / .3, 0, 1); solid = np.maximum(solid, body); floor[y0:y1, x0:x1] = here * r * (1 - solid) + 168 * r * solid   # sunlight patches do not shine through a machine
v = 1 - .2 * np.clip(np.hypot(xx / W - .5, (yy / H - .5) * .8) * 1.5 - .35, 0, 1)
im = Image.fromarray((np.clip(floor * v[..., None], 0, 255) + .5).astype(np.uint8)); im.save(f"{out}/floor.webp", quality=80, method=6); print(im.size)

cart = Image.open(f"{src}/cart-1.png").convert("RGB"); big = [v * 4 for v in cart.size]; m = Image.new("L", big); d = ImageDraw.Draw(m)
for c in CART: d.polygon([(x * 4, y * 4) for x, y in c], fill=255)
for c in WHEELS: d.ellipse([v * 4 for v in c], fill=255)
shade = Image.new("L", cart.size); d = ImageDraw.Draw(shade); d.polygon([(74, 232), (150, 232), (372, 322), (262, 384), (212, 366)], fill=150); shade = shade.filter(ImageFilter.GaussianBlur(13))
m = np.asarray(m.resize(cart.size, Image.LANCZOS).filter(ImageFilter.GaussianBlur(.5)), np.float32)[..., None] / 255; dark = np.asarray(shade, np.float32)[..., None] / 255; a = m + dark * (1 - m)
rgb = np.asarray(cart, np.float32) * m / np.maximum(a, 1e-3) + np.array([34, 33, 31]) * (1 - m / np.maximum(a, 1e-3)); im = Image.fromarray(np.clip(np.dstack([rgb, a * 255]), 0, 255).astype(np.uint8), "RGBA").crop((40, 90, 408, 408)); im = im.resize((220, round(220 * im.height / im.width)), Image.LANCZOS); im.save(f"{out}/cart.webp", quality=86, method=6); print(im.size)
