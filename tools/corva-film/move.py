"""Moves the rain, the water and the sparks that are already in a photo, so the photo stays a photo.

    pip install numpy opencv-python-headless     (and ffmpeg)
    python move.py hotel hotel.png hotel.mp4
    python move.py cut cut.png cut.mp4

Drops and sparks are lifted off as "what is brighter than its surroundings", and only that
layer moves: down, or away from the torch. Two or three copies fade into each other, so the
4 seconds loop without a jump. A video model (clip.py) made the same hotel look like a game.
"""
import subprocess, sys, cv2, numpy as np

what, src, out = sys.argv[1:4]; N = 96; im = cv2.cvtColor(cv2.imread(src), cv2.COLOR_BGR2RGB).astype(np.float32); H, W = im.shape[:2]; rng = np.random.default_rng(2)
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32); warp = lambda a, x, y: cv2.remap(a, x, y, cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT, borderValue=0)
def area(pts, soft):
    m = np.zeros((H, W), np.uint8); cv2.fillPoly(m, [np.array(pts, np.int32)], 255); return (cv2.GaussianBlur(m, (0, 0), soft) / 255.)[..., None].astype(np.float32)
def above(w, h, soft=0):   # the thin bright things
    k = cv2.getStructuringElement(cv2.MORPH_ELLIPSE if h > 1 else cv2.MORPH_RECT, (w, h)); return np.maximum(im - cv2.morphologyEx(im, cv2.MORPH_OPEN, k), 0)
def copies(t, long, n):   # where each copy is on its way (0 to 1), how visible, and which round it is on
    for i in range(n): p = (t / long + i / n) % 1; yield p, np.sin(np.pi * p) ** 2 * 2 / n, int(t / long + i / n) % (N // long) + i * 17
def noise(cell):   # soft noise that repeats after N frames
    s = (N // 4, H // cell + 2, W // cell + 2); a = rng.normal(0, 1, s).astype(np.float32)
    def at(t): q = t / 4; i = int(q); f = q - i; f = f * f * (3 - 2 * f); return cv2.resize(a[i % s[0]] * (1 - f) + a[(i + 1) % s[0]] * f, (W, H), interpolation=cv2.INTER_CUBIC)
    return at

if what == "hotel":
    rain = above(9, 1) * area([(1046, 120), (1279, 60), (1279, 560), (1046, 520)], 16) * (1 - area([(1060, 170), (1130, 170), (1130, 245), (1060, 245)], 8)); fall = area([(632, 384), (702, 382), (738, 450), (752, 560), (756, 634), (690, 634), (640, 560), (636, 450)], 5); water = above(11, 1) * fall
    still = im - rain * .85 - water * .8; L = np.interp(yy[:, 0], [380, 450, 634], [634, 638, 668]).astype(np.float32); R = np.interp(yy[:, 0], [380, 450, 560, 634], [700, 736, 750, 754]).astype(np.float32); u = (xx - L[:, None]) / (R - L)[:, None]
    ground = area([(0, 602), (500, 628), (560, 640), (930, 640), (1279, 590), (1279, 719), (0, 719)], 6); wide, fine = noise(30), noise(3); splash = np.exp(-(((xx - 732) / 46) ** 2 + ((yy - 640) / 12) ** 2))[..., None]
    def frame(t):
        f = still.copy()
        for p, a, k in copies(t, 12, 3): f += warp(rain, (xx + (k * 53) % 60 - 30 + (p - .5) * 26).astype(np.float32), yy - (p - .5) * 230) * a * .95
        for p, a, k in copies(t, 16, 3):
            y = yy - (p - .5) * 150; j = np.clip(y, 380, 634); lx, rx = np.interp(j[:, 0], np.arange(H), L), np.interp(j[:, 0], np.arange(H), R); f += warp(water, (lx[:, None] + u * (rx - lx)[:, None]).astype(np.float32), y) * a * fall * 1.25
        a, b = wide(t), fine(t); g = cv2.remap(im, xx + a * .35, yy + a * .7, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT); lum = np.clip(g.mean(-1, keepdims=True) / 90, 0, 1); f = f * (1 - ground) + g * (1 + .13 * b[..., None] * lum) * ground
        return f + splash * (26 + 20 * b[..., None])
else:
    ox, oy = 672., 366.; thin = above(17, 17); warm = np.clip((im[..., :1] - im[..., 2:] - 18) / 40, 0, 1); line = area([(0, 122), (0, 158), (560, 336), (655, 372), (655, 350), (560, 312)], 3)
    spark = thin * warm * area([(0, 0), (560, 0), (560, 190), (652, 250), (650, 372), (672, 372), (672, 480), (0, 480)], 3) * (1 - line)
    hit = cv2.dilate((spark.max(-1) > 16).astype(np.uint8), np.ones((5, 5), np.uint8)); still = cv2.inpaint(im.astype(np.uint8), hit, 4, cv2.INPAINT_TELEA).astype(np.float32); hit = cv2.GaussianBlur(hit * 1., (0, 0), 1)[..., None].astype(np.float32); far = np.hypot(xx - ox, yy - oy)[..., None]; core = np.clip((120 - far) / 55, 0, 1)
    still = im * (1 - hit) + still * hit; still = still * (1 - core) + im * core; spark = np.maximum(im - still, 0) * np.clip((330 - far) / 60, 0, 1)
    glow = np.exp(-(((xx - ox) / 150) ** 2 + ((yy - oy) / 110) ** 2))[..., None]; near = np.exp(-(((xx - ox) / 34) ** 2 + ((yy - oy) / 30) ** 2))[..., None]
    smoke = area([(694, 360), (706, 250), (760, 216), (850, 250), (830, 340), (760, 372)], 16); beat = np.interp(np.arange(N * 1.), np.arange(0, N + 1, 2), np.append(b := rng.normal(0, 1, N // 2), b[0])); puff = noise(60); side = (xx < 668)[..., None]
    def frame(t):
        f = still.copy(); a = puff(t); m = np.zeros_like(im)
        for p, w, k in copies(t, 48, 2): m += cv2.remap(im, xx - (p - .5) * 26 + a * 2, yy + (p - .5) * 40 + a * 2, cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT) * w
        f = f * (1 - smoke) + m * smoke
        for p, w, k in copies(t, 12, 3):
            s = .3 + 1.5 * p; th = ((k * 37) % 21 - 10) * .012; dx, dy = (xx - ox) / s, (yy - oy - 26 * p * p) / s; f += warp(spark, (ox + dx * np.cos(th) - dy * np.sin(th)).astype(np.float32), (oy + dx * np.sin(th) + dy * np.cos(th)).astype(np.float32)) * w * 1.35 * side
        return f * (1 + glow * .10 * beat[t] + near * .10 * beat[t])
grain = [rng.normal(0, 1.6, (H, W, 1)).astype(np.float32) for _ in range(8)]
p = subprocess.Popen(["ffmpeg", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", "24", "-i", "-", "-c:v", "libx264", "-preset", "slow", "-crf", "25", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out], stdin=subprocess.PIPE)
for t in range(N): p.stdin.write((np.clip(frame(t) + grain[t % 8], 0, 255) + .5).astype(np.uint8).tobytes())
p.stdin.close(); p.wait()
