"""Watchtower pictures to one array. python -I data.py <folder with the parquet files> <out folder>

Pyro-SDIS, Apache 2.0: huggingface.co/datasets/pyronear/pyro-sdis
Whole cameras are held out, so the test shows towers the network has never seen.
"""
import collections
import glob
import os
import sys

import cv2
import numpy as np
import pyarrow.parquet as pq

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
files = sorted(glob.glob(f"{src}/*.parquet"))
meta = []
for f in files:
    t = pq.read_table(f, columns=["camera", "partner", "date", "annotations"])
    meta += [(r["partner"] + "/" + r["camera"].rsplit("-", 1)[0], r["camera"], r["date"], r["annotations"]) for r in t.to_pylist()]
site = collections.Counter(m[0] for m in meta)
names = sorted(site); rng = np.random.default_rng(4); rng.shuffle(names)
held, n = set(), 0
for s in names:  # whole sites, until a tenth of the pictures is held out
    if n < len(meta) / 10 and site[s] < len(meta) / 20: held.add(s); n += site[s]
blob, at, boxes, i = open(f"{out}/jpg.bin", "wb"), [0], [], 0
for f in files:
    for b in pq.ParquetFile(f).iter_batches(200, columns=["image"]):
        for r in b.to_pylist():
            blob.write(r["image"]["bytes"]); at.append(at[-1] + len(r["image"]["bytes"]))
            for l in meta[i][3].strip().split("\n"):
                if l.strip():
                    v = [float(x) for x in l.split()[1:5]]
                    boxes.append([i, (v[0] - v[2] / 2) * 1280, (v[1] - v[3] / 2) * 720, v[2] * 1280, v[3] * 720])
            i += 1
np.savez(f"{out}/rows.npz", at=np.array(at), boxes=np.array(boxes, np.float32), held=np.array([m[0] in held for m in meta]), camera=[m[1] for m in meta], date=[m[2] for m in meta])
print(i, "pictures,", len(names), "sites,", len(held), "held out with", n, "pictures")
