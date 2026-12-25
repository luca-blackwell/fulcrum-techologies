"""Trains the thermal network. python train.py <data folder> <out folder> [steps]"""
import math
import os
import pathlib
import sys
import time

import cv2
import numpy as np
import torch
import torch.nn.functional as F

from model import Eye

cv2.setNumThreads(1)
data, out, STEPS = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 6000
X = np.load(f"{data}/frames.npy", mmap_mode="r")
R = np.load(f"{data}/rows.npz")["rows"]
clip, kind, held, box = R[:, 0].astype(int), R[:, 1].astype(int), R[:, 2] > 0, R[:, 3:]
first = np.r_[True, clip[1:] != clip[:-1]]
start = np.maximum.accumulate(np.where(first, np.arange(len(R)), 0))
ok = ~np.isnan(box[:, 0]) & (np.arange(len(R)) - start >= 2)
TRAIN = [np.flatnonzero(ok & ~held & (kind == k)) for k in range(4)]
TEST = np.flatnonzero(ok & held)[::4]


def sample(rng):
    """Three frames and their boxes, moved, scaled, mirrored, with other flying things pasted in."""
    k = rng.choice(4, p=[.4, .25, .175, .175])
    i = rng.choice(TRAIN[k])
    f = np.stack([X[i - 2], X[i - 1], X[i]], -1).astype(np.float32)
    old = box[i - 2] if not np.isnan(box[i - 2][0]) else box[i]
    things = [(k, box[i], old)]
    for _ in range(rng.choice(4, p=[.4, .3, .2, .1])):  # more than one at a time
        k2 = rng.choice(4, p=[.45, .3, .15, .1]); j = rng.choice(TRAIN[k2])
        b2 = [box[j - 2], box[j - 1], box[j]]
        if np.isnan(np.array(b2)).any() or b2[2][2] > 80: continue
        sx, sy = rng.uniform(-200, 200), rng.uniform(-120, 90)
        spots = []
        for n, b in enumerate(b2):
            x, y, w, h = [int(round(v)) for v in b]
            px, py = int(x + sx), int(y + sy)
            if x < 0 or y < 0 or x + w > 320 or y + h > 256 or px < 0 or py < 0 or px + w > 320 or py + h > 256 or w < 3 or h < 3: break
            p = np.asarray(X[j - 2 + n][y:y + h, x:x + w], np.float32)
            edge = np.concatenate([p[0], p[-1], p[:, 0], p[:, -1]])
            hot = p - np.median(edge); hot[np.abs(hot) < 2.5 * edge.std() + 4] = 0  # only the thing, not its sky
            spots.append((n, px, py, w, h, hot))
        if len(spots) < 3 or any(abs(spots[2][1] - t[1][0]) < 20 and abs(spots[2][2] - t[1][1]) < 20 for t in things): continue
        for n, px, py, w, h, hot in spots: f[py:py + h, px:px + w, n] += hot
        things.append((k2, np.array(spots[2][1:5], float), np.array(spots[0][1:5], float)))
    z = math.exp(rng.uniform(-.3, .45)); m = rng.choice([-1, 1])
    M = np.array([[m * z, 0, 160 - m * z * 160 + rng.uniform(-60, 60)], [0, z, 128 - z * 128 + rng.uniform(-45, 45)]])
    f = cv2.warpAffine(f, M, (320, 256), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    f = (f / 255 - .5) * rng.uniform(.6, 1.5) + .5 + rng.uniform(-.2, .2)
    if rng.random() < .15: f = 1 - f  # black hot, as some cameras show it
    f = np.clip(f + rng.normal(0, rng.choice([0, .01, .03, .08]), f.shape), 0, 1)
    heat, shape, at = np.zeros((4, 64, 80), np.float32), np.zeros((6, 64, 80), np.float32), np.zeros((64, 80), np.float32)
    for k, b, o in things:
        c = M[:, :2] @ [b[0] + b[2] / 2, b[1] + b[3] / 2] + M[:, 2]; q = M[:, :2] @ [o[0] + o[2] / 2, o[1] + o[3] / 2] + M[:, 2]
        cx, cy = c / 4; ix, iy = int(cx), int(cy)
        if not (0 <= ix < 80 and 0 <= iy < 64): continue
        s = max(1.0, z * max(b[2], b[3]) / 4 / 5)
        yy, xx = np.ogrid[:64, :80]
        heat[k] = np.maximum(heat[k], np.exp(-((xx - ix) ** 2 + (yy - iy) ** 2) / (2 * s * s)))
        shape[:, iy, ix] = [cx - ix, cy - iy, math.log(max(1, b[2] * z) / 16), math.log(max(1, b[3] * z) / 16), (q[0] - c[0]) / 16, (q[1] - c[1]) / 16]
        at[iy, ix] = 1
    return f.transpose(2, 0, 1).astype(np.float32), heat, shape, at


class Set(torch.utils.data.IterableDataset):
    def __iter__(self):
        rng = np.random.default_rng(torch.utils.data.get_worker_info().seed)
        while True: yield sample(rng)


def loss(p, s, heat, shape, at):
    pos = heat.eq(1).float(); q = p.sigmoid().clamp(1e-4, 1 - 1e-4)
    focal = -(pos * (1 - q) ** 2 * q.log() + (1 - pos) * (1 - heat) ** 4 * q ** 2 * (1 - q).log()).sum()
    w = torch.tensor([1, 1, .3, .3, 1, 1.]).view(1, 6, 1, 1)
    return (focal + (F.smooth_l1_loss(s, shape, reduction="none", beta=.2) * w * at[:, None]).sum()) / at.sum().clamp(min=1)


@torch.no_grad()
def test(m):
    """On clips it never saw: is the strongest answer on the target, and is the kind right?"""
    m.eval(); hit = np.zeros((4, 4)); n = np.zeros(4); extra = 0; err = []
    for a in range(0, len(TEST), 32):
        I = TEST[a:a + 32]
        p, s = m(torch.from_numpy(np.stack([np.stack([X[i - 2], X[i - 1], X[i]]) for i in I]).astype(np.float32) / 255))
        q = p.sigmoid(); q = q * (F.max_pool2d(q, 5, 1, 2) == q)
        for r, i in enumerate(I):
            b, k = box[i], kind[i]; n[k] += 1
            kk, yy, xx = torch.nonzero(q[r] > .3, as_tuple=True); best = None
            for c, y, x in zip(kk.tolist(), yy.tolist(), xx.tolist()):
                px, py = (x + float(s[r, 0, y, x])) * 4, (y + float(s[r, 1, y, x])) * 4
                near = abs(px - b[0] - b[2] / 2) < b[2] / 2 + 3 and abs(py - b[1] - b[3] / 2) < b[3] / 2 + 3
                v = float(q[r, c, y, x])
                if near and (best is None or v > best[0]): best = (v, c, math.hypot(px - b[0] - b[2] / 2, py - b[1] - b[3] / 2))
                extra += not near
            if best: hit[k, best[1]] += 1; err.append(best[2])
    m.train()
    return hit, n, extra / len(TEST), float(np.median(err)) if err else None


if __name__ == "__main__":
    torch.manual_seed(1); m = Eye(); avg = Eye(); avg.load_state_dict(m.state_dict())
    opt = torch.optim.AdamW(m.parameters(), 1.5e-3, weight_decay=.02)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 1.5e-3, total_steps=STEPS, pct_start=.1)
    torch.set_num_threads(3); it = iter(torch.utils.data.DataLoader(Set(), 16, num_workers=2, prefetch_factor=4, generator=torch.Generator().manual_seed(int(time.time())))); t = time.time(); run = 0; begun = 0
    keep = pathlib.Path(out) / "eye-resume.pt"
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
        if step % 750 == 0 or step == STEPS:
            hit, n, extra, err = test(avg); torch.save(avg.state_dict(), f"{out}/eye.pt")
            print("TEST found", (hit.sum(1) / n).round(3), "right kind", (np.diag(hit) / n).round(3), "extra per frame", round(extra, 3), "px off", err, "\n", hit.astype(int).tolist(), flush=True)
