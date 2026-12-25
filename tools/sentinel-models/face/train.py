"""Trains the face network. python train.py <data folder> <out folder> [steps]

ArcFace: every person in training gets a direction in 256 dimensions, and the
right one has to win even after an extra angle is added against it. The people
in the test set are never seen in training.
"""
import math
import os
import pathlib
import sys
import time

import cv2
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

from face import Face

cv2.setNumThreads(1)


def main():
    data, out, STEPS = sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 8000
    X = np.load(f"{data}/crops.npy", mmap_mode="r"); Z = np.load(f"{data}/rows.npz")
    split, who, var = Z["split"], Z["who"], Z["var"]
    names = {n: i for i, n in enumerate(sorted(set(who[split == "train"])))}
    of = [[] for _ in names]
    for i in np.flatnonzero(split == "train"): of[names[who[i]]].append(i)
    TEST = np.flatnonzero(split == "test")

    def sample(rng):
        k = rng.integers(len(of)); f = X[rng.choice(of[k])]
        z = math.exp(rng.uniform(-.12, .15)); M = cv2.getRotationMatrix2D((56, 56), rng.uniform(-12, 12), z); M[:, 2] += rng.uniform(-6, 6, 2)
        if rng.random() < .5: M[0] = [-M[0, 0], -M[0, 1], 111 - M[0, 2]]
        f = cv2.warpAffine(f, M, (112, 112), borderMode=cv2.BORDER_REFLECT)
        if rng.random() < .35:  # a face far from the camera
            s = int(rng.uniform(24, 80)); f = cv2.resize(cv2.resize(f, (s, s), interpolation=cv2.INTER_AREA), (112, 112))
        f = f.astype(np.float32) / 255
        if rng.random() < .35: f = np.repeat((f @ rng.dirichlet([2, 2, 2]).astype(np.float32))[..., None], 3, 2)
        f = np.clip((f - .5) * rng.uniform(.6, 1.4) + .5 + rng.uniform(-.2, .2), 0, 1) ** rng.uniform(.7, 1.4)
        if rng.random() < .3: w, h = rng.integers(15, 50, 2); x, y = rng.integers(0, 112 - w), rng.integers(0, 112 - h); f[y:y + h, x:x + w] = rng.random()
        return np.clip(f + rng.normal(0, rng.choice([0, .02, .05]), f.shape), 0, 1).transpose(2, 0, 1).astype(np.float32), k

    class Set(torch.utils.data.IterableDataset):
        def __iter__(self):
            rng = np.random.default_rng(torch.utils.data.get_worker_info().seed)
            while True: yield sample(rng)

    @torch.no_grad()
    def test(m):
        """Two pictures: the same person or not? At one false match in a thousand and in ten thousand."""
        m.eval(); E = []
        for a in range(0, len(TEST), 64):
            x = torch.from_numpy(np.stack([X[i] for i in TEST[a:a + 64]]).transpose(0, 3, 1, 2).astype(np.float32) / 255)
            E.append(F.normalize(m(x) + m(x.flip(3))))
        m.train(); E = torch.cat(E).numpy(); w, v = who[TEST], var[TEST]; base = v == "base"
        S = E @ E[base].T; same = w[:, None] == w[base][None]; other = np.sort(S[~same]); r = {}
        for name, pick in (("all", ~base), ("night", np.isin(v, ["v20", "v21", "v22"])), ("cap or sunglasses", np.isin(v, ["v10", "v11"])), ("profile", v == "v03")):
            g = S[pick][same[pick]]; r[name] = [round(float((g > other[-int(len(other) * q)]).mean()), 3) for q in (1e-3, 1e-4)]
        return r, "limits", [round(float(other[-int(len(other) * q)]), 3) for q in (1e-3, 1e-4)]

    torch.manual_seed(1); m, avg = Face(), Face(); avg.load_state_dict(m.state_dict())
    print(sum(p.numel() for p in m.parameters()), "learned numbers,", len(of), "people, test", len(set(who[TEST])), flush=True)
    m = m.to(memory_format=torch.channels_last)  # a third faster on a processor
    head = nn.Parameter(torch.randn(len(of), 256) * .01)
    opt = torch.optim.AdamW([{"params": m.parameters()}, {"params": [head], "weight_decay": 1e-3}], 1.5e-3, weight_decay=.05)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, 1.5e-3, total_steps=STEPS, pct_start=.1)
    torch.set_num_threads(3); it = iter(torch.utils.data.DataLoader(Set(), 96, num_workers=2, prefetch_factor=4, generator=torch.Generator().manual_seed(int(time.time())))); t = time.time(); run = begun = 0; hits = 0
    keep = pathlib.Path(out) / "face-resume.pt"
    if len(sys.argv) > 4: print(m.load_state_dict(torch.load(sys.argv[4]), strict=False)); avg.load_state_dict(m.state_dict())
    if keep.exists():
        c = torch.load(keep); m.load_state_dict(c["m"]); avg.load_state_dict(c["avg"]); head.data = c["head"]; opt.load_state_dict(c["opt"]); sched.load_state_dict(c["sched"]); begun, run = c["step"], c["run"]; print("resumed at", begun, flush=True)
    for step in range(begun + 1, STEPS + 1):
        x, y = next(it); x = x.to(memory_format=torch.channels_last); cos = F.linear(F.normalize(m(x)), F.normalize(head)).clamp(-.9999, .9999)
        add = .35 * min(1, max(0, step / STEPS - .3) / .3)  # first learn the people, then demand more and more distance
        angle = cos.acos(); right = F.one_hot(y, len(of)).bool()
        l = F.cross_entropy(32 * torch.where(right, (angle + add).clamp(max=math.pi).cos(), cos), y)
        hits += float((cos.argmax(1) == y).float().mean())
        opt.zero_grad(); l.backward(); torch.nn.utils.clip_grad_norm_(m.parameters(), 5.); opt.step(); sched.step(); run = .98 * run + .02 * l.item() if run else l.item()
        with torch.no_grad():
            d = min(.998, step / (step + 20))
            for a, b in zip(avg.state_dict().values(), m.state_dict().values()): a.lerp_(b, 1 - d) if a.is_floating_point() else a.copy_(b)
        if step % 250 == 0: torch.save(dict(m=m.state_dict(), avg=avg.state_dict(), head=head.data, opt=opt.state_dict(), sched=sched.state_dict(), step=step, run=run), f"{keep}.part"); os.replace(f"{keep}.part", keep)
        if step % 100 == 0: print(step, round(run, 3), f"{hits:.1f}% right,", int(time.time() - t), "s", flush=True); hits = 0
        if step % 1000 == 0 or step == STEPS: torch.save(avg.state_dict(), f"{out}/face.pt"); print("TEST", test(avg), flush=True)


if __name__ == "__main__": main()
