"""Trains the smoke network. python train.py <data folder> <out folder> [steps]

The same architecture as the drone network, on color pictures. It learns on
pieces of 320 x 256 pixels at full detail, because young smoke is 35 pixels wide.
"""
import math
import os
import pathlib
import sys
import time

import cv2
import numpy as np
import torch
import torch.nn.functional as F

sys.path.insert(0, str(pathlib.Path(__file__).parents[1] / "drone"))
from model import Eye  # noqa: E402

cv2.setNumThreads(1)
data, out, STEPS = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 6000
Z = np.load(f"{data}/rows.npz"); at, held = Z["at"], Z["held"]
BLOB = np.memmap(f"{data}/jpg.bin", np.uint8, "r")
OF = [[] for _ in held]
for b in Z["boxes"]: OF[int(b[0])].append(b[1:])
SMOKE = [np.flatnonzero([bool(b) and h == t for b, h in zip(OF, held)]) for t in (False, True)]
CLEAR = [np.flatnonzero([not b and h == t for b, h in zip(OF, held)]) for t in (False, True)]
TILES = [(x, y) for y in (0, 232, 464) for x in (0, 240, 480, 720, 960)]  # 15 pieces cover a picture


def picture(i):
    im = cv2.imdecode(np.asarray(BLOB[at[i]:at[i + 1]]), 1)
    return im if im.shape[:2] == (720, 1280) else cv2.resize(im, (1280, 720))


def samples(rng):
    """Three pieces of one picture: at least one with smoke, if it has any."""
    i = rng.choice(CLEAR[0]) if rng.random() < .25 else rng.choice(SMOKE[0])
    im = picture(i)
    for n in range(3):
        z = math.exp(rng.uniform(-.45, .5)); m = rng.choice([-1, 1])
        if OF[i] and n < 2:
            x, y, w, h = OF[i][rng.integers(len(OF[i]))]
            if max(w, h) * z > 230: z = 230 / max(w, h)
            cx, cy = x + w / 2 + rng.uniform(-120, 120) / z, y + h / 2 + rng.uniform(-90, 90) / z
        else: cx, cy = rng.uniform(130, 1150), rng.uniform(100, 620)
        M = np.array([[m * z, 0, 160 - m * z * cx], [0, z, 128 - z * cy]])
        f = cv2.warpAffine(im, M, (320, 256), flags=cv2.INTER_AREA if z < 1 else cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT).astype(np.float32) / 255
        f = (f - .5) * rng.uniform(.7, 1.3) + .5 + rng.uniform(-.15, .15) + rng.normal(0, .04, 3)
        if rng.random() < .15: f = np.repeat(f.mean(2, keepdims=True), 3, 2)  # night cameras have no color
        f = np.clip(f + rng.normal(0, rng.choice([0, .01, .03]), f.shape), 0, 1)
        heat, shape, on = np.zeros((1, 64, 80), np.float32), np.zeros((6, 64, 80), np.float32), np.zeros((64, 80), np.float32)
        for x, y, w, h in OF[i]:
            gx, gy = (M[:, :2] @ [x + w / 2, y + h / 2] + M[:, 2]) / 4; ix, iy = int(gx), int(gy)
            if not (0 <= ix < 80 and 0 <= iy < 64): continue
            s = max(1.0, z * max(w, h) / 4 / 5); yy, xx = np.ogrid[:64, :80]
            heat[0] = np.maximum(heat[0], np.exp(-((xx - ix) ** 2 + (yy - iy) ** 2) / (2 * s * s)))
            shape[:4, iy, ix] = [gx - ix, gy - iy, math.log(max(1, w * z) / 32), math.log(max(1, h * z) / 32)]; on[iy, ix] = 1
        yield f.transpose(2, 0, 1).astype(np.float32), heat, shape, on


class Set(torch.utils.data.IterableDataset):
    def __iter__(self):
        rng = np.random.default_rng(torch.utils.data.get_worker_info().seed); pool = []
        while True:  # mixed, so one batch holds many pictures
            while len(pool) < 48: pool += list(samples(rng))
            yield pool.pop(rng.integers(len(pool)))


def loss(p, s, heat, shape, on):
    pos = heat.eq(1).float(); q = p.sigmoid().clamp(1e-4, 1 - 1e-4)
    focal = -(pos * (1 - q) ** 2 * q.log() + (1 - pos) * (1 - heat) ** 4 * q ** 2 * (1 - q).log()).sum()
    return (focal + (F.smooth_l1_loss(s, shape, reduction="none", beta=.2).mul(torch.tensor([.5, .5, .3, .3, 0, 0]).view(1, 6, 1, 1)) * on[:, None]).sum()) / on.sum().clamp(min=1)


@torch.no_grad()
def score(m, im):
    """The strongest smoke in a whole picture: how sure, and where."""
    x = np.stack([im[y:y + 256, x:x + 320] for x, y in TILES]).transpose(0, 3, 1, 2).astype(np.float32) / 255
    p, s = m(torch.from_numpy(x)); q = p.sigmoid()[:, 0]; best = []
    q = q * (F.max_pool2d(q[:, None], 9, 1, 4)[:, 0] == q)
    for t, y, x in torch.nonzero(q > .03).tolist():
        best.append((float(q[t, y, x]), TILES[t][0] + 4 * (x + float(s[t, 0, y, x])), TILES[t][1] + 4 * (y + float(s[t, 1, y, x])), 32 * math.exp(float(s[t, 2, y, x])), 32 * math.exp(float(s[t, 3, y, x]))))
    return sorted(best, reverse=True)[:8]


def test(m, every):
    """On towers it never saw: pictures with smoke found (in the right place), false alarms on hard clear ones."""
    m.eval(); yes, no = [], []
    for i in SMOKE[1][::every]:
        ok = [b[0] for b in score(m, picture(i)) if any(abs(b[1] - x - w / 2) < w / 2 + 12 and abs(b[2] - y - h / 2) < h / 2 + 12 for x, y, w, h in OF[i])]
        yes.append(max(ok, default=0))
    for i in CLEAR[1][::max(1, every // 4)]: no.append(max((b[0] for b in score(m, picture(i))), default=0))
    m.train(); yes, no = np.array(yes), np.array(no)
    return len(yes), len(no), {c: (round(float((yes > c).mean()), 3), round(float((no > c).mean()), 3)) for c in (.1, .2, .3, .4, .5)}


if __name__ == "__main__":
    print("train", len(SMOKE[0]), len(CLEAR[0]), "test", len(SMOKE[1]), len(CLEAR[1]), flush=True)
    torch.manual_seed(1); m = Eye(kinds=1)
    if len(sys.argv) > 4:  # start from the drone network: edges and textures are the same
        old = {k: v for k, v in torch.load(sys.argv[4]).items() if k in m.state_dict() and m.state_dict()[k].shape == v.shape}
        print("reused", len(old), "layers"); m.load_state_dict(old, strict=False)
    avg = Eye(kinds=1); avg.load_state_dict(m.state_dict())
    opt = torch.optim.AdamW(m.parameters(), 1.5e-3, weight_decay=.03)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 1.5e-3, total_steps=STEPS, pct_start=.1)
    torch.set_num_threads(3); it = iter(torch.utils.data.DataLoader(Set(), 16, num_workers=2, prefetch_factor=4, generator=torch.Generator().manual_seed(int(time.time())))); t = time.time(); run = 0; begun = 0
    keep = pathlib.Path(out) / "smoke-resume.pt"
    if keep.exists():  # go on after a stop
        c = torch.load(keep); m.load_state_dict(c["m"]); avg.load_state_dict(c["avg"]); opt.load_state_dict(c["opt"]); sched.load_state_dict(c["sched"]); begun, run = c["step"], c["run"]
        print("resumed at", begun, flush=True)
    for step in range(begun + 1, STEPS + 1):
        x, *y = next(it); l = loss(*m(x), *y); opt.zero_grad(); l.backward()
        torch.nn.utils.clip_grad_norm_(m.parameters(), 5.); opt.step(); sched.step(); run = .98 * run + .02 * l.item() if run else l.item()
        with torch.no_grad():
            d = min(.998, step / (step + 20))
            for a, b in zip(avg.state_dict().values(), m.state_dict().values()): a.lerp_(b, 1 - d) if a.is_floating_point() else a.copy_(b)
        if step % 250 == 0:
            torch.save(dict(m=m.state_dict(), avg=avg.state_dict(), opt=opt.state_dict(), sched=sched.state_dict(), step=step, run=run), f"{keep}.part"); os.replace(f"{keep}.part", keep)
        if step % 50 == 0: print(step, round(run, 3), int(time.time() - t), "s", flush=True)
        if step % 1000 == 0 or step == STEPS:
            torch.save(avg.state_dict(), f"{out}/smoke.pt"); print("TEST found, false alarms", *test(avg, 10 if step < STEPS else 1), flush=True)
